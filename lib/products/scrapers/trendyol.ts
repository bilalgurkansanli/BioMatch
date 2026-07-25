import type { MarketplaceScraper } from "./types";

/**
 * ---------------------------------------------------------------------------
 * Trendyol scraper — DEVRE DIŞI
 * ---------------------------------------------------------------------------
 * Ölçüm (2026-07-25, TR ev bağlantısı):
 *
 *   GET https://www.trendyol.com/sr?q=mouse            -> 403 (Cloudflare)
 *   GET https://public.trendyol.com/.../infinite-scroll -> DNS/bağlantı hatası
 *
 * Trendyol arama sayfasını bot korumasının arkasına almış durumda. Bunu
 * aşmanın yolları (proxy rotasyonu, headless tarayıcı ile parmak izi taklidi,
 * CAPTCHA çözümü) açıkça "istenmeyen trafiği engelleme" mekanizmasını
 * atlatmak anlamına gelir; bu projede yapılmıyor.
 *
 * Meşru yol: Trendyol Satıcı/İş Ortağı API'si veya affiliate programı.
 * Erişim sağlandığında bu dosya `enabled: true` yapılıp `search()` doldurulur;
 * başka hiçbir yerde değişiklik gerekmez.
 * ---------------------------------------------------------------------------
 */
export const trendyolScraper: MarketplaceScraper = {
  marketplace: "TRENDYOL",
  enabled: false,
  disabledReason:
    "Arama sayfası bot korumasıyla 403 dönüyor; resmî API erişimi gerekiyor.",

  async search() {
    throw new Error("Trendyol scraper devre dışı.");
  },
};
