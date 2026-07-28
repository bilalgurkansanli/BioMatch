/**
 * ---------------------------------------------------------------------------
 * Kaynak taraması
 * ---------------------------------------------------------------------------
 * Türkiye pazaryerlerini/mağazalarını tarar ve her biri için şunu söyler:
 * "buradan robots.txt'ye uyarak ürün verisi çekebilir miyiz?"
 *
 * Neden bir betik: kaynak durumu ZAMANLA DEĞİŞİYOR. Amazon bir gün 503
 * veriyor, ertesi gün 46 ürün. Cloudflare bir siteye geliyor, başkasından
 * kalkıyor. Elle yapılan tek seferlik bir deneme birkaç hafta sonra yanlış
 * bilgi olur; bu betik yeniden çalıştırılabilir.
 *
 * İki açıdan bakar:
 *   1. ARAMA yolu  — /ara?q=..., /search?q=...
 *   2. KATEGORİ yolu — ana sayfadan bulunan gerçek bir katalog bağlantısı
 *
 * İkisinin ayrılması önemli: bazı siteler robots.txt'de aramayı yasaklayıp
 * kategori sayfalarını serbest bırakıyor. Arama kapalı diye kaynağı elemek,
 * açık duran kapıyı görmemek olurdu.
 *
 * Kullanım: npm run scan:sources
 *           npm run scan:sources -- vatan mediamarkt      (yalnız bunlar)
 * ---------------------------------------------------------------------------
 */

import { __robotsInternals } from "../lib/products/scrapers/http";

const { parseRobots, isPathAllowed } = __robotsInternals;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/131.0.0.0 Safari/537.36";

interface Source {
  name: string;
  origin: string;
  /** Bilinen arama yolu şablonu; `%s` sorgu ile değişir. */
  search?: string;
}

const SOURCES: Source[] = [
  // Genel pazaryerleri
  { name: "hepsiburada", origin: "https://www.hepsiburada.com", search: "/ara?q=%s" },
  { name: "amazon", origin: "https://www.amazon.com.tr", search: "/s?k=%s" },
  { name: "trendyol", origin: "https://www.trendyol.com", search: "/sr?q=%s" },
  { name: "n11", origin: "https://www.n11.com", search: "/arama?q=%s" },
  { name: "pazarama", origin: "https://www.pazarama.com", search: "/arama?q=%s" },
  { name: "ciceksepeti", origin: "https://www.ciceksepeti.com", search: "/arama?query=%s" },
  { name: "pttavm", origin: "https://www.pttavm.com", search: "/arama?q=%s" },
  { name: "idefix", origin: "https://www.idefix.com", search: "/search?Q=%s" },
  { name: "morhipo", origin: "https://www.morhipo.com", search: "/arama?q=%s" },

  // Elektronik / bilgisayar
  { name: "vatan", origin: "https://www.vatanbilgisayar.com", search: "/arama/%s/" },
  { name: "mediamarkt", origin: "https://www.mediamarkt.com.tr", search: "/tr/search.html?query=%s" },
  { name: "teknosa", origin: "https://www.teknosa.com", search: "/arama/?s=%s" },
  { name: "incehesap", origin: "https://www.incehesap.com", search: "/ara/%s/" },
  { name: "itopya", origin: "https://www.itopya.com", search: "/arama?q=%s" },
  { name: "sinerji", origin: "https://www.sinerji.gen.tr", search: "/arama?q=%s" },
  { name: "gamegaraj", origin: "https://www.gamegaraj.com", search: "/arama?q=%s" },

  // Ev / yapı market
  { name: "koctas", origin: "https://www.koctas.com.tr", search: "/arama?q=%s" },
  { name: "tekzen", origin: "https://www.tekzen.com.tr", search: "/arama?q=%s" },
  { name: "bauhaus", origin: "https://www.bauhaus.com.tr", search: "/arama?q=%s" },
  { name: "evidea", origin: "https://www.evidea.com", search: "/arama?q=%s" },

  // Kitap / medya
  { name: "kitapyurdu", origin: "https://www.kitapyurdu.com", search: "/index.php?route=product/search&filter_name=%s" },
  { name: "dr", origin: "https://www.dr.com.tr", search: "/search?q=%s" },

  // Kozmetik / market / pet
  { name: "gratis", origin: "https://www.gratis.com", search: "/arama?q=%s" },
  { name: "watsons", origin: "https://www.watsons.com.tr", search: "/search?text=%s" },
  { name: "migros", origin: "https://www.migros.com.tr", search: "/arama?q=%s" },
  { name: "a101", origin: "https://www.a101.com.tr", search: "/arama?k=%s" },
  { name: "petlebi", origin: "https://www.petlebi.com", search: "/arama?q=%s" },

  // Spor / outdoor
  { name: "decathlon", origin: "https://www.decathlon.com.tr", search: "/search?q=%s" },
  { name: "sportive", origin: "https://www.sportive.com.tr", search: "/arama?q=%s" },
];

const TIMEOUT_MS = 20_000;
/** Host'lara ardışık yüklenmemek için taramalar arası bekleme. */
const POLITE_DELAY_MS = 900;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Fetched {
  status: number | null;
  body: string;
  error?: string;
}

async function get(url: string): Promise<Fetched> {
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": UA,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "tr-TR,tr;q=0.9",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });

    return { status: response.status, body: await response.text() };
  } catch (cause) {
    return { status: null, body: "", error: (cause as Error).message };
  }
}

/** Cloudflare (ya da benzeri) bot duvarı mı? */
function isChallenged(body: string): boolean {
  return /Just a moment|Attention Required|cdn-cgi\/challenge|Checking your browser/i.test(
    body,
  );
}

/** Amazon'un "otomatik erişim" sayfası 200 ile de gelebiliyor. */
function isBotWall(body: string): boolean {
  return /automated access|otomatik erişim|api-services-support/i.test(body);
}

/**
 * Sayfada ürün listesi var mı?
 *
 * Kesin bir ölçüt yok; fiyat işaretlerinin SAYISINA bakılıyor. Tek tük fiyat
 * her sayfada olabilir (kampanya bandı), ama bir katalog sayfasında onlarca
 * fiyat bulunur.
 */
function priceSignals(body: string): number {
  const text = body.replace(/<[^>]+>/g, " ");

  /**
   * Türkçe fiyat biçimi (1.649,00) tek başına aranır; "TL" ekini şart koşmak
   * yanıltıcıydı. Pazaryerleri fiyatı parçalı işaretlemede veriyor —
   * "1.649," ve "00 TL" ayrı elementlerde — ve etiket temizliği araya boşluk
   * koyunca ek kayboluyordu. Hepsiburada'da 36 ürün varken 14 sayılmasının
   * sebebi buydu.
   */
  return (text.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) ?? []).length;
}

/** robots.txt'yi bir kez çeker ve yol denetleyicisi döndürür. */
async function robotsChecker(
  origin: string,
): Promise<{ allows: (path: string) => boolean; rules: number }> {
  const response = await get(`${origin}/robots.txt`);

  const parsed =
    response.status === 200
      ? parseRobots(response.body)
      : { allow: [], disallow: [] };

  return {
    allows: (path: string) =>
      isPathAllowed(path, { ...parsed, fetchedAt: Date.now() }),
    rules: parsed.disallow.length,
  };
}

/**
 * Ana sayfadan katalog görünümlü bir bağlantı seçer.
 *
 * URL şablonlarını tahmin etmek yerine sitenin kendi bağlantılarını
 * kullanıyoruz: her sitenin kategori yapısı farklı ve tahmin 404 üretiyor.
 */
/**
 * Katalog görünümlü ürün kategorisi kelimeleri.
 *
 * Bir kategori sayfası ile bir kampanya sayfasını ayırt etmenin en ucuz yolu:
 * gerçek kategoriler ÜRÜN adı taşır ("mouse", "supurge"), kampanyalar
 * pazarlama dili taşır ("webeozel", "firsat").
 */
const CATEGORY_WORDS =
  /mouse|klavye|kulaklik|kulaklık|laptop|notebook|bilgisayar|telefon|tablet|televizyon|monitor|supurge|süpürge|beyaz-esya|elektronik|mutfak|mobilya|oyuncak|kitap|kozmetik|bakim|ayakkabi|giyim|spor|bebek|pet|kedi|kopek|kamera|saat|aksesuar/i;

const SKIP_WORDS =
  /giris|login|uye|hesap|sepet|basket|cart|kampanya|indirim|firsat|webeozel|outlet|blog|haber|iletisim|hakkimizda|yardim|kariyer|sozlesme|gizlilik|cerez|siparis|favori|checkout|mobil-uygulama|hediyekarti|plus|toptan|marka$|\.(jpg|png|svg|pdf|css|js)$/i;

/**
 * Ana sayfadan katalog görünümlü bağlantı ADAYLARINI puanlayarak sıralar.
 *
 * Önceki sürüm ilk eşleşeni alıyordu ve bu neredeyse her zaman bir kampanya
 * banner'ıydı — MediaMarkt'ta `/tr/checkout`, Vatan'da `/webeozel-urunler`.
 * Kaynağın kapalı görünmesinin sebebi kaynağın kendisi değil, yanlış sayfaya
 * bakmamızdı.
 */
function findCategoryPaths(html: string, origin: string): string[] {
  const host = new URL(origin).host;
  const seen = new Set<string>();
  const scored: { path: string; score: number }[] = [];

  for (const match of html.matchAll(/<a[^>]+href="([^"]+)"/gi)) {
    let path: string;

    try {
      const url = new URL(match[1], origin);
      if (url.host !== host) continue;
      path = url.pathname;
    } catch {
      continue;
    }

    if (seen.has(path) || SKIP_WORDS.test(path)) continue;
    seen.add(path);

    const depth = path.split("/").filter(Boolean).length;
    if (depth < 1 || depth > 3) continue;
    if (path.length < 6 || path.length > 70) continue;
    // Ürün detay sayfası kategori değildir.
    if (/-p-|\bp-\d|\/dp\/|\/product\//i.test(path)) continue;

    scored.push({ path, score: CATEGORY_WORDS.test(path) ? 2 : 0 });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .filter((entry) => entry.score > 0)
    .slice(0, 4)
    .map((entry) => entry.path);
}

interface Row {
  name: string;
  robotsRules: number;
  searchAllowed: boolean | null;
  searchStatus: string;
  categoryPath: string | null;
  categoryAllowed: boolean | null;
  categoryStatus: string;
  verdict: string;
}

function describe(response: Fetched, prices: number): string {
  if (response.error) return `ERR`;
  if (response.status !== 200) return `${response.status}`;
  if (isChallenged(response.body)) return "CF";
  if (isBotWall(response.body)) return "BOT";
  return `200/${prices}₺`;
}

async function scan(source: Source): Promise<Row> {
  const robots = await robotsChecker(source.origin);

  // --- Arama yolu ---
  let searchAllowed: boolean | null = null;
  let searchStatus = "-";

  if (source.search) {
    const path = source.search.replace("%s", encodeURIComponent("kablosuz mouse"));
    searchAllowed = robots.allows(path);

    if (searchAllowed) {
      await sleep(POLITE_DELAY_MS);
      const response = await get(source.origin + path);
      searchStatus = describe(response, priceSignals(response.body));
    } else {
      searchStatus = "robots✗";
    }
  }

  // --- Kategori yolu ---
  await sleep(POLITE_DELAY_MS);
  const home = await get(source.origin + "/");

  let categoryPath: string | null = null;
  let categoryAllowed: boolean | null = null;
  let categoryStatus = "-";

  if (home.status === 200 && !isChallenged(home.body)) {
    /**
     * Birden fazla aday denenir. Tek adayla yetinmek, sitenin ana sayfasında
     * kategoriden önce duran bir kampanya bağlantısı yüzünden çalışan bir
     * kaynağı "kapalı" göstermeye yetiyordu.
     */
    for (const candidate of findCategoryPaths(home.body, source.origin)) {
      categoryPath = candidate;
      categoryAllowed = robots.allows(candidate);

      if (!categoryAllowed) {
        categoryStatus = "robots✗";
        continue;
      }

      await sleep(POLITE_DELAY_MS);
      const response = await get(source.origin + candidate);
      categoryStatus = describe(response, priceSignals(response.body));

      // Ürün listesi bulunduysa daha fazla aday denemeye gerek yok.
      if (/^200\/\d+₺$/.test(categoryStatus) && priceSignals(response.body) >= 10) {
        break;
      }
    }
  } else {
    categoryStatus = isChallenged(home.body) ? "CF(ana)" : `${home.status ?? "ERR"}`;
  }

  // --- Karar ---
  const usable = (status: string) => /^200\/(\d+)₺$/.test(status) &&
    Number(status.match(/^200\/(\d+)₺$/)![1]) >= 10;

  let verdict = "kapalı";
  if (usable(searchStatus)) verdict = "ARAMA ✅";
  else if (usable(categoryStatus)) verdict = "KATEGORİ ✅";
  else if (searchStatus === "robots✗" && categoryStatus === "robots✗") verdict = "robots yasak";
  else if (/CF/.test(searchStatus + categoryStatus)) verdict = "Cloudflare";
  else if (/BOT/.test(searchStatus + categoryStatus)) verdict = "bot duvarı";

  return {
    name: source.name,
    robotsRules: robots.rules,
    searchAllowed,
    searchStatus,
    categoryPath,
    categoryAllowed,
    categoryStatus,
    verdict,
  };
}

// ---------------------------------------------------------------------------

const filter = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
const targets = filter.length
  ? SOURCES.filter((source) => filter.includes(source.name))
  : SOURCES;

console.log(`\n${targets.length} kaynak taranıyor...\n`);
console.log(
  "kaynak".padEnd(14) +
    "arama".padEnd(12) +
    "kategori".padEnd(12) +
    "kategori yolu".padEnd(30) +
    "sonuç",
);
console.log("-".repeat(96));

const rows: Row[] = [];

for (const source of targets) {
  try {
    const row = await scan(source);
    rows.push(row);

    console.log(
      row.name.padEnd(14) +
        row.searchStatus.padEnd(12) +
        row.categoryStatus.padEnd(12) +
        (row.categoryPath ?? "-").slice(0, 28).padEnd(30) +
        row.verdict,
    );
  } catch (cause) {
    console.log(`${source.name.padEnd(14)} HATA: ${(cause as Error).message}`);
  }
}

// ---------------------------------------------------------------------------

const usable = rows.filter((row) => row.verdict.includes("✅"));

console.log("\n" + "=".repeat(96));
console.log(`KULLANILABİLİR: ${usable.length}/${rows.length}`);
for (const row of usable) {
  const via = row.verdict.startsWith("ARAMA") ? "arama" : `kategori (${row.categoryPath})`;
  console.log(`  ✅ ${row.name.padEnd(14)} ${via}`);
}
console.log("\nNot: 200/N₺ = sayfa açıldı ve N adet fiyat işareti bulundu.");
console.log("     CF = Cloudflare duvarı, BOT = bot engeli, robots✗ = robots.txt yasaklıyor\n");
