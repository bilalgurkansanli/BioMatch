import type { Marketplace } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Scraper sözleşmesi
 * ---------------------------------------------------------------------------
 * Her pazaryeri kendi HTML yapısını bilir ve dışarıya aynı tipi döndürür.
 * Yeni bir pazaryeri eklemek = bu arayüzü uygulayan bir dosya + index'e kayıt.
 * ---------------------------------------------------------------------------
 */

/** Bir pazaryerinden çekilmiş ham ürün. */
export interface ScrapedProduct {
  marketplace: Marketplace;
  /** Pazaryerinin kendi ürün kimliği (Amazon ASIN, HB ürün kodu). */
  externalId: string;

  name: string;
  /** Başlıktan çıkarılan marka; bulunamazsa null. */
  brand: string | null;

  price: number;
  /** 0.0 – 5.0; sayfada yoksa null. */
  rating: number | null;
  reviewCount: number;

  imageUrl: string | null;
  productUrl: string;
}

export interface ScrapeResult {
  marketplace: Marketplace;
  products: ScrapedProduct[];
  /** Başarısızsa sebebi — kullanıcıya değil, loga gider. */
  error?: string;
  /** İstek süresi (ms); teşhis için. */
  durationMs: number;
}

export interface MarketplaceScraper {
  marketplace: Marketplace;
  /** Devre dışıysa neden — `enabled: false` olan scraper hiç çağrılmaz. */
  enabled: boolean;
  disabledReason?: string;
  /** Arama sorgusunu çalıştırır ve ürünleri döndürür. */
  search(query: string, signal: AbortSignal): Promise<ScrapedProduct[]>;
}
