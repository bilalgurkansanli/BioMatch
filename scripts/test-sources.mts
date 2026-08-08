/**
 * ---------------------------------------------------------------------------
 * Kaynak seçimi — Akakçe öncelikli, yedekler ancak o düşünce
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:sources
 *
 * SABİTLEDİĞİ DAVRANIŞ ve neden sessizce bozulabilir:
 *
 *   1. Akakçe yolu AÇIKKEN dönen liste yalnızca Akakçe. Yedekler o turda hiç
 *      çağrılmamalı — çağrılsalardı aynı bilgi ikinci kez toplanır ve tur, o
 *      isteklerin en yavaşı kadar uzardı.
 *   2. Akakçe yolu KAPALIYKEN yedekler devreye giriyor: Hepsiburada + Amazon.
 *   3. MediaMarkt ve Trendyol yedek kümesinde DEĞİL ama kayıtlı kalıyor —
 *      koda dokunmadan geri açılabilsinler diye.
 *
 * Bu kural tek bir dizinin sırasına bakıyor (`FALLBACK_SCRAPERS`); birinin
 * oraya "bir kaynak daha ekleyeyim" demesi yeter ve hiçbir test kırılmazdı.
 * ---------------------------------------------------------------------------
 */

import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });

const { activeScrapers, SCRAPERS } = await import("../lib/products/scrapers/index");

let hata = 0;

function kontrol(etiket: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) hata++;
  console.log(
    `${ok ? "  GECTI " : "X KALDI"}  ${etiket}` +
      (ok
        ? ` — ${JSON.stringify(actual)}`
        : ` — beklenen ${JSON.stringify(expected)}, gelen ${JSON.stringify(actual)}`),
  );
}

const adlari = () => activeScrapers().map((s) => s.marketplace);

const yedekAnahtarlar = Object.keys(process.env).filter((k) =>
  /^FIRECRAWL_API_KEY(_\d+)?$/.test(k),
);
const kayit = new Map(yedekAnahtarlar.map((k) => [k, process.env[k]]));

try {
  // --- 1. Akakçe yolu açık ---------------------------------------------------
  console.log("\n=== Firecrawl anahtarı VAR — Akakçe öncelikli ===");
  process.env.FIRECRAWL_API_KEY = "fc-test-anahtari";
  for (const k of yedekAnahtarlar) if (k !== "FIRECRAWL_API_KEY") delete process.env[k];

  kontrol("yalnızca Akakçe çalışıyor", adlari(), ["AKAKCE"]);
  kontrol(
    "Hepsiburada bu turda YOK",
    adlari().includes("HEPSIBURADA"),
    false,
  );
  kontrol("Amazon bu turda YOK", adlari().includes("AMAZON_TR"), false);

  // --- 2. Akakçe yolu kapalı -------------------------------------------------
  console.log("\n=== Firecrawl anahtarı YOK — yedeğe düşülüyor ===");
  for (const k of yedekAnahtarlar) delete process.env[k];
  delete process.env.FIRECRAWL_API_KEY;

  kontrol("yedekler: Hepsiburada + Amazon", adlari(), ["HEPSIBURADA", "AMAZON_TR"]);
  kontrol("Akakçe artık listede yok", adlari().includes("AKAKCE"), false);
  kontrol("MediaMarkt yedek DEĞİL", adlari().includes("MEDIAMARKT"), false);
  kontrol("Trendyol yedek DEĞİL", adlari().includes("TRENDYOL"), false);

  // --- 3. Kayıt görünürlüğü --------------------------------------------------
  console.log("\n=== Kayıtlı kaynaklar (görünürlük) ===");
  const kayitli = SCRAPERS.map((s) => s.marketplace);
  kontrol("MediaMarkt hâlâ kayıtlı", kayitli.includes("MEDIAMARKT"), true);
  kontrol("Trendyol hâlâ kayıtlı", kayitli.includes("TRENDYOL"), true);
  kontrol("Akakçe kayıtlı ve açık", SCRAPERS.some((s) => s.marketplace === "AKAKCE" && s.enabled), true);
} finally {
  for (const [k, v] of kayit) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

console.log(hata === 0 ? "\nTUMU GECTI" : `\n${hata} KONTROL KALDI`);
process.exit(hata === 0 ? 0 : 1);
