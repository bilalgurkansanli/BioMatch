import * as cheerio from "cheerio";

import { fetchHtml } from "./http";
import { extractBrand, parseCount, parsePrice, parseRating } from "./parse";
import type { MarketplaceScraper, ScrapedProduct } from "./types";

/**
 * ---------------------------------------------------------------------------
 * Amazon TR scraper
 * ---------------------------------------------------------------------------
 * Arama sonuç sayfası sunucuda render edilir; ürünler
 * `div[data-component-type="s-search-result"]` bloklarında bulunur.
 *
 * robots.txt (2026-07 itibarıyla) `/s` arama yolunu yasaklamıyor; yine de her
 * istekte `fetchHtml` içinde kontrol ediliyor.
 * ---------------------------------------------------------------------------
 */

const BASE = "https://www.amazon.com.tr";

function searchUrl(query: string, page: number): string {
  const url = `${BASE}/s?k=${encodeURIComponent(query)}`;
  return page > 1 ? `${url}&page=${page}` : url;
}

/**
 * ÖLÇÜM NOTU (2026-07-25): Amazon TR agresif hız sınırlaması uyguluyor.
 * Aynı IP'den ardışık birkaç sorgudan sonra 503 "Üzgünüz" sayfası dönüyor
 * (içeriğinde `automated access` ve `api-services-support@amazon.com`).
 * Bu yüzden host aralığı 4 sn'ye çıkarıldı (bkz. http.ts HOST_INTERVALS).
 *
 * Parser'ın kendisi doğrulandı: 200 dönen gerçek arama sayfasında 60 karttan
 * 57'si ayrıştırıldı (kalan 3'ünün fiyatı yok). Yani sonuç gelmediğinde sorun
 * ayrıştırmada değil, erişimde.
 *
 * Kalıcı çözüm: Amazon Product Advertising API (affiliate hesabı gerektirir).
 */
export const amazonScraper: MarketplaceScraper = {
  marketplace: "AMAZON_TR",
  enabled: true,

  async search(query, signal, page): Promise<ScrapedProduct[]> {
    const html = await fetchHtml(searchUrl(query, page), signal);
    const $ = cheerio.load(html);

    const products: ScrapedProduct[] = [];

    $('div[data-component-type="s-search-result"]').each((_, element) => {
      const card = $(element);
      const asin = card.attr("data-asin")?.trim();
      if (!asin) return;

      // `h2 span` temiz başlığı verir; h2'nin aria-label'ı "Sponsorlu Reklam -"
      // önekini içerdiği için kullanılmaz.
      const name = card.find("h2 span").first().text().trim();
      if (!name) return;

      const price = parsePrice(
        card.find(".a-price .a-offscreen").first().text(),
      );
      if (price === null) return; // fiyatı olmayan liste öğesi (reklam bandı vb.)

      // "5 yıldız üzerinden 4,4"
      const rating = parseRating(card.find(".a-icon-alt").first().text());

      /**
       * Kartta "derecelendirme" geçen İKİ bağlantı var:
       *   "5 yıldız üzerinden 4,4, derecelendirme ayrıntıları"  <- puan linki
       *   "18.564 derecelendirme"                                <- yorum sayısı
       * İlkini alan bir seçici her üründe yorum sayısını 5 olarak okur
       * (yıldız sayısını). "yıldız" geçenler bu yüzden eleniyor.
       */
      const reviewLabel = card
        .find('a[aria-label*="derecelendirme"]')
        .filter((_index, node) => !/yıldız/i.test($(node).attr("aria-label") ?? ""))
        .first()
        .attr("aria-label");

      const reviewCount = parseCount(reviewLabel);

      const imageUrl = card.find("img.s-image").attr("src") ?? null;

      products.push({
        marketplace: "AMAZON_TR",
        externalId: asin,
        name,
        brand: extractBrand(name),
        price,
        rating,
        reviewCount,
        imageUrl,
        /**
         * Karttaki bağlantı sponsorlu ürünlerde `/sspa/click?...` yönlendirme
         * adresidir. ASIN'den kurulan kanonik `/dp/` adresi hem kalıcı hem de
         * reklam takibi içermez.
         */
        productUrl: `${BASE}/dp/${asin}`,
      });
    });

    return products;
  },
};
