/**
 * ---------------------------------------------------------------------------
 * Akakçe kaynağı testi
 * ---------------------------------------------------------------------------
 * İki mod:
 *
 *   npm run test:akakce -- --fixture <dosya.html>   → 0 kredi, ayrıştırma testi
 *   npm run test:akakce -- "deniz gözlüğü"          → 1 kredi/sorgu, canlı
 *
 * Canlı mod kredi harcar. Bu yüzden varsayılan TEK sorgudur ve script hem
 * öncesinde hem sonrasında kalan krediyi yazar — ne harcandığı görünür olsun.
 * Firecrawl'un kendi önbelleği (6 saat) sayesinde aynı sorgunun tekrarı tam
 * kredi yazmaz.
 *
 * `--save <dosya>` ile çekilen HTML diske yazılır; sonraki koşular fixture
 * modunda hiç kredi harcamadan çalışır.
 * ---------------------------------------------------------------------------
 */

import { readFile, writeFile } from "node:fs/promises";

import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });

const { parseAkakceHtml, AKAKCE_ATTEMPT_MS } = await import(
  "../lib/products/scrapers/akakce"
);
const { firecrawlCredits, firecrawlHtml, isFirecrawlConfigured } = await import(
  "../lib/products/scrapers/firecrawl"
);
const { SCRAPERS } = await import("../lib/products/scrapers/index");
/**
 * Bütçe SABİT YAZILMAZ, kaynağından okunur.
 *
 * Elle yazıldığında bayatladı: değer 6 sn'den 14 sn'ye çıktıktan sonra da
 * betik "6 sn aşıldı" uyarısı basmaya devam etti, yani sağlıklı bir çekimi
 * arızalı gösterdi. `fetch.ts` veritabanına yalnızca dinamik import ile
 * dokunuyor, dolayısıyla bu import bir bağlantı açmaz.
 */
const { SCRAPE_BUDGET_MS } = await import("../lib/products/fetch");

// ---------------------------------------------------------------------------
// Argümanlar
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);

function flag(name: string): string | null {
  const index = argv.indexOf(name);
  return index >= 0 ? (argv[index + 1] ?? null) : null;
}

const fixturePath = flag("--fixture");
const savePath = flag("--save");

/** Bayrakları ve onların değerlerini attıktan sonra kalan ilk serbest argüman. */
const positional = argv.filter((arg, index) => {
  if (arg.startsWith("--")) return false;
  const previous = argv[index - 1];
  return !(previous === "--fixture" || previous === "--save");
});

const query = positional[0] ?? "deniz gözlüğü";

let failures = 0;

function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures++;
  console.log(`  ${ok ? "✓" : "✗"} ${label.padEnd(46)} ${detail}`);
}

const lira = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
});

// ---------------------------------------------------------------------------
// HTML'i getir
// ---------------------------------------------------------------------------

let html: string;
let elapsedMs = 0;

if (fixturePath) {
  console.log(`\n=== Fixture: ${fixturePath} (0 kredi) ===\n`);
  html = await readFile(fixturePath, "utf8");
} else {
  if (!isFirecrawlConfigured()) {
    console.error(
      "\n✗ FIRECRAWL_API_KEY tanımlı değil. .env.local dosyasına ekleyin " +
        "ya da --fixture ile çevrimdışı çalıştırın.\n",
    );
    process.exit(1);
  }

  /** Tüm anahtarların toplam kalan kredisi. */
  const total = (rows: Awaited<ReturnType<typeof firecrawlCredits>>) =>
    rows.reduce((sum, row) => sum + row.remaining, 0);

  const before = await firecrawlCredits();
  console.log(`\n=== Canlı: "${query}" ===`);
  console.log(`Anahtar sayısı: ${before.length}`);
  for (const row of before) {
    console.log(
      `  ${row.index + 1}. anahtar: ${row.remaining} / ${row.plan}` +
        (row.locked ? "  (KİLİTLİ)" : ""),
    );
  }
  console.log(`Toplam kalan: ${total(before)}\n`);

  const url = `https://www.akakce.com/arama/?q=${encodeURIComponent(query)}`;
  const startedAt = Date.now();

  try {
    html = await firecrawlHtml(url, new AbortController().signal, AKAKCE_ATTEMPT_MS);
  } catch (cause) {
    console.error(`\n✗ Çekilemedi: ${cause instanceof Error ? cause.message : cause}\n`);
    process.exit(1);
  }

  elapsedMs = Date.now() - startedAt;

  const after = await firecrawlCredits();
  console.log(
    `Toplam kalan (sonra): ${total(after)} — bu koşuda harcanan: ` +
      `${total(before) - total(after)}\n`,
  );

  if (savePath) {
    await writeFile(savePath, html, "utf8");
    console.log(`HTML kaydedildi: ${savePath}\n`);
  }
}

// ---------------------------------------------------------------------------
// Ayrıştırma
// ---------------------------------------------------------------------------

const products = parseAkakceHtml(html);

console.log("=== Ayrıştırma ===");
check("ürün bulundu", products.length > 0, `${products.length} ürün`);
check(
  "hepsinde link var",
  products.every((p) => p.productUrl.startsWith("https://www.akakce.com/")),
);
check("hepsinde geçerli fiyat var", products.every((p) => p.price > 0));
check("hepsinde ad var", products.every((p) => p.name.trim().length > 0));
check(
  "kimlikler tekil",
  new Set(products.map((p) => p.externalId)).size === products.length,
);
check(
  "marka doluluk oranı",
  products.filter((p) => p.brand).length / Math.max(1, products.length) > 0.5,
  `${products.filter((p) => p.brand).length}/${products.length}`,
);
check(
  "satıcı sayısı okundu",
  products.some((p) => (p.sellerCount ?? 0) > 1),
  `en yüksek: ${Math.max(0, ...products.map((p) => p.sellerCount ?? 0))} mağaza`,
);
check(
  "scraper kayıtlı",
  SCRAPERS.some((scraper) => scraper.marketplace === "AKAKCE" && scraper.enabled),
);

// ---------------------------------------------------------------------------
// Örnek çıktı
// ---------------------------------------------------------------------------

console.log("\n=== İlk 10 ürün ===");
for (const product of products.slice(0, 10)) {
  console.log(
    `  ${lira.format(product.price).padStart(12)}  ` +
      `${String(product.sellerCount ?? 1).padStart(3)} mağaza  ` +
      `${(product.brand ?? "—").padEnd(14).slice(0, 14)}  ` +
      product.name.slice(0, 62),
  );
}

if (elapsedMs > 0) {
  console.log(`\nSüre: ${elapsedMs} ms`);
  /**
   * Firecrawl tur bütçesini aşarsa sohbet turu Akakçe'yi hiç bekleyemez —
   * bütçenin yükseltilmesi gerekir.
   */
  if (elapsedMs > SCRAPE_BUDGET_MS) {
    console.log(
      `⚠ ${SCRAPE_BUDGET_MS / 1000} sn'lik SCRAPE_BUDGET_MS aşıldı. Bu süreyle ` +
        `canlı sohbette Akakçe iptal edilir; bütçe yükseltilmeli.`,
    );
  }
}

console.log(
  failures === 0
    ? `\n✓ Tüm kontroller geçti (${products.length} ürün).\n`
    : `\n✗ ${failures} kontrol başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
