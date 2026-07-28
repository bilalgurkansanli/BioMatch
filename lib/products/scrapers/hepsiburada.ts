import * as cheerio from "cheerio";

import { fetchHtml } from "./http";
import { extractBrand, parseCount, parsePrice, parseRating } from "./parse";
import type { MarketplaceScraper, ScrapedProduct } from "./types";

/**
 * ---------------------------------------------------------------------------
 * Hepsiburada scraper
 * ---------------------------------------------------------------------------
 * Arama sonuçları sunucuda render edilir. Sınıf adları CSS Modules ile
 * karıştırıldığı için (`productCard-module_article__HJ97o`) seçicilerde tam
 * eşleşme değil, ÖN EK eşleşmesi kullanılır — hash kısmı her derlemede değişir.
 *
 * Puan ve yorum sayısı ekran okuyucu etiketinde birlikte veriliyor:
 *   "Ürün puanı 4.6, 517 değerlendirme"
 * ---------------------------------------------------------------------------
 */

const BASE = "https://www.hepsiburada.com";

function searchUrl(query: string, page: number): string {
  const url = `${BASE}/ara?q=${encodeURIComponent(query)}`;
  return page > 1 ? `${url}&sayfa=${page}` : url;
}

/**
 * Ürün kimliğini bağlantıdan çıkarır.
 * `/logitech-m220-...-p-HBV00000226OO`  -> HBV00000226OO
 * `/lenovo-150-...-pm-HBC00007CCYTT`    -> HBC00007CCYTT
 */
function extractProductId(href: string): string | null {
  const match = href.match(/-p[m]?-([A-Za-z0-9]+)(?:\?|$)/);
  return match ? match[1] : null;
}

export const hepsiburadaScraper: MarketplaceScraper = {
  marketplace: "HEPSIBURADA",
  enabled: true,

  async search(query, signal, page): Promise<ScrapedProduct[]> {
    const html = await fetchHtml(searchUrl(query, page), signal);
    const $ = cheerio.load(html);

    const products: ScrapedProduct[] = [];

    $("li[class*=productListContent]").each((_, element) => {
      const card = $(element);
      const link = card.find("a[class*=productCardLink]").first();

      const href = link.attr("href");
      if (!href) return;

      const externalId = extractProductId(href);
      if (!externalId) return;

      // `title` niteliği tam ve temiz başlığı taşır; kart metni rozet ve
      // kampanya yazılarıyla karışıktır.
      const name = (link.attr("title") ?? "").trim();
      if (!name) return;

      /**
       * Fiyat sırayla denenir: indirimli nihai fiyat, yoksa liste fiyatı.
       * `finalPriceFraction` sadece kuruş kısmını (",89 TL") içerdiği için
       * bilinçli olarak dışlanır.
       */
      const priceText =
        card
          .find('[class*="price-module_finalPrice__"]')
          .not('[class*="finalPriceFraction"]')
          .first()
          .text() ||
        card.find('[class*="price-module_originalPrice__"]').first().text();

      const price = parsePrice(priceText);
      if (price === null) return;

      // "Ürün puanı 4.6, 517 değerlendirme"
      const ratingLabel = card
        .find("[class*=srOnly]")
        .filter((_i, el) => /ürün puanı/i.test($(el).text()))
        .first()
        .text();

      const rating = parseRating(
        ratingLabel.match(/ürün puanı\s*([\d.,]+)/i)?.[1] ?? null,
      );
      const reviewCount = parseCount(
        ratingLabel.match(/,\s*([\d.]+)\s*değerlendirme/i)?.[1] ?? null,
      );

      /**
       * ÖLÇÜM: 37 karttan yalnızca ilk ~12'si görselini sunucuda render
       * ediyor; geri kalanında hiç `<img>` yok (istemci tarafında yükleniyor).
       * Ürün adı, fiyatı ve puanı hepsinde var — yalnızca görsel eksik.
       *
       * Bu yüzden null dönmek normal bir durum, hata değil. Çağıran taraf
       * kategori SVG'sine düşüyor (bkz. fetch.ts → normalize).
       */
      const imageUrl = card.find("img[class*=hbImage]").first().attr("src") ?? null;

      products.push({
        marketplace: "HEPSIBURADA",
        externalId,
        name,
        brand: extractBrand(name),
        price,
        rating,
        reviewCount,
        imageUrl,
        productUrl: href.startsWith("http") ? href : `${BASE}${href}`,
      });
    });

    return products;
  },
};
