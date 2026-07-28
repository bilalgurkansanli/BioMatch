import { fetchHtml } from "./http";
import { extractBrand } from "./parse";
import type { MarketplaceScraper, ScrapedProduct } from "./types";

/**
 * ---------------------------------------------------------------------------
 * MediaMarkt scraper — KATEGORİ üzerinden
 * ---------------------------------------------------------------------------
 * Diğer scraper'lardan farkı: arama kutusunu KULLANMAZ, kategori sayfalarını
 * okur. Sebep robots.txt:
 *
 *   Disallow: /*​/search.html
 *   Disallow: /*query=
 *
 * Arama yolu açıkça yasak. Kategori yolları ise serbest — ve zaten ihtiyacımız
 * olan veri orada. Aramayı yasaklayan bir siteyi tamamen elemek, açık duran
 * kapıyı görmemek olurdu.
 *
 * Ayrıştırma CSS seçicileriyle değil, sitenin kendi yayınladığı `ld+json`
 * `ItemList` yapısıyla yapılır. Bu veri arama motorları için bilerek konuyor;
 * sınıf adlarından farklı olarak her derlemede değişmiyor ve ad, fiyat, puan,
 * yorum sayısı, görsel, link alanlarının hepsini tek yerde veriyor.
 * ---------------------------------------------------------------------------
 */

const BASE = "https://www.mediamarkt.com.tr";

/**
 * Kategori haritası: bizim arama terimimizde geçen kelime -> MediaMarkt yolu.
 *
 * MediaMarkt bir ELEKTRONİK mağazası; listede olmayan bir ürün (deniz gözlüğü,
 * kedi maması) için kaynak sessizce boş döner. Bu doğru davranış — orada
 * gerçekten satılmıyor.
 *
 * Sıra ÖNEMLİ: daha spesifik olan önce gelir. "oyuncu kablosuz mouse" sorgusu
 * hem "oyuncu mouse" hem "mouse" ile eşleşiyor; ilki daha isabetli sonuç verir.
 */
const CATEGORY_PATHS: [match: string, path: string][] = [
  ["oyuncu mouse", "/tr/category/oyuncu-mouse-798054.html"],
  ["oyuncu klavye", "/tr/category/oyuncu-klavye-875086.html"],
  ["oyuncu kulaklık", "/tr/category/oyuncu-kulakliklari-837510.html"],
  ["oyuncu laptop", "/tr/category/oyuncu-laptop-878043.html"],
  ["robot süpürge", "/tr/category/robot-supurge-465744.html"],
  ["dikey süpürge", "/tr/category/dikey-supurge-465743.html"],
  ["mouse", "/tr/category/mouse-798014.html"],
  ["klavye", "/tr/category/klavye-798012.html"],
  ["kulaklık", "/tr/category/oyuncu-kulakliklari-837510.html"],
  ["monitör", "/tr/category/monitor-818179.html"],
  ["laptop", "/tr/category/oyuncu-laptop-878043.html"],
  ["tablet", "/tr/category/tabletler-639520.html"],
  ["televizyon", "/tr/category/televizyon-465019.html"],
  ["cep telefonu", "/tr/category/cep-telefonlari-504171.html"],
  ["telefon", "/tr/category/cep-telefonlari-504171.html"],
  ["süpürge", "/tr/category/supurgeler-465738.html"],
];

/** Türkçe karşılaştırma için sadeleştirir: "Kulaklık" -> "kulaklik". */
function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c");
}

/** Sorguya en uygun kategori yolunu seçer; yoksa null. */
function categoryFor(query: string): string | null {
  const folded = fold(query);

  for (const [match, path] of CATEGORY_PATHS) {
    if (folded.includes(fold(match))) return path;
  }

  return null;
}

function categoryUrl(path: string, page: number): string {
  return page > 1 ? `${BASE}${path}?page=${page}` : `${BASE}${path}`;
}

// ---------------------------------------------------------------------------
// ld+json ayrıştırma
// ---------------------------------------------------------------------------

interface JsonLdProduct {
  name?: unknown;
  image?: unknown;
  url?: unknown;
  offers?: { price?: unknown; priceCurrency?: unknown };
  aggregateRating?: { ratingValue?: unknown; reviewCount?: unknown };
}

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

/**
 * Sayfadaki `ItemList` bloğunu bulur.
 *
 * Sayfada birden fazla `ld+json` var (`BreadcrumbList` de bir tane); tip
 * kontrolü olmadan yanlış bloğu okuruz.
 */
function extractItemList(html: string): JsonLdProduct[] {
  const blocks = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  for (const block of blocks) {
    try {
      const parsed = JSON.parse(block[1].trim());
      if (parsed?.["@type"] !== "ItemList") continue;

      const elements = parsed.itemListElement;
      if (!Array.isArray(elements)) continue;

      return elements
        .map((entry) => entry?.item)
        .filter((item): item is JsonLdProduct => Boolean(item));
    } catch {
      // Bozuk blok diğerlerini engellemesin.
    }
  }

  return [];
}

/**
 * Ürün kimliğini adresten çıkarır.
 * `/tr/product/_steelseries-rival-3-...-1247667.html` -> 1247667
 */
function extractProductId(url: string): string | null {
  return url.match(/-(\d+)\.html(?:\?|$)/)?.[1] ?? null;
}

// ---------------------------------------------------------------------------

export const mediamarktScraper: MarketplaceScraper = {
  marketplace: "MEDIAMARKT",
  enabled: true,

  async search(query, signal, page): Promise<ScrapedProduct[]> {
    const path = categoryFor(query);

    /**
     * Kategori eşleşmedi: MediaMarkt bu ürünü satmıyor demektir. Boş dönmek
     * doğru davranış — arama kutusu yasak olduğu için "yine de bir bakalım"
     * seçeneğimiz yok.
     */
    if (!path) return [];

    /**
     * Çağrı başına İKİ sayfa okunur.
     *
     * MediaMarkt sayfa başına yalnızca 12 ürün veriyor ve sayfa boyutu
     * parametresi kabul etmiyor (pageSize/size/limit denendi, hepsi 12).
     * Hepsiburada ise 36 döndürüyor. Bu kaynak esas olarak FİYAT
     * KARŞILAŞTIRMASI için var; örtüşme yüzeyi dar kalırsa aynı ürünü iki
     * mağazada yakalama şansı düşüyor ve karşılaştırma hiç oluşmuyor.
     *
     * İki sayfa 24 ürün eder ve ek istek yalnızca bu host'un kendi zaman
     * çizgisinde sıraya girer — diğer pazaryerleri paralel çalıştığı için
     * turun toplam süresini uzatmaz.
     */
    const pages = [page * 2 - 1, page * 2];
    const products: ScrapedProduct[] = [];
    const items = [];

    for (const pageNumber of pages) {
      const html = await fetchHtml(categoryUrl(path, pageNumber), signal);
      items.push(...extractItemList(html));
    }

    for (const item of items) {
      const url = typeof item.url === "string" ? item.url : null;
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!url || !name) continue;

      const externalId = extractProductId(url);
      if (!externalId) continue;

      const price = toNumber(item.offers?.price);
      if (price === null || price <= 0) continue;

      const rating = toNumber(item.aggregateRating?.ratingValue);
      const reviewCount = toNumber(item.aggregateRating?.reviewCount);

      products.push({
        marketplace: "MEDIAMARKT",
        externalId,
        name,
        brand: extractBrand(name),
        price,
        // Puanı olmayan ürünlerde alan hiç gelmiyor; 0 yazmak "kötü puan"
        // anlamına gelirdi.
        rating: rating !== null && rating > 0 ? rating : null,
        reviewCount: reviewCount ?? 0,
        imageUrl: typeof item.image === "string" ? item.image : null,
        productUrl: url,
      });
    }

    return products;
  },
};
