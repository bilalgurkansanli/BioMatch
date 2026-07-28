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

  /**
   * Bu ürünü satan mağaza sayısı.
   *
   * Yalnızca fiyat karşılaştırma kaynakları (Akakçe) doldurur; tek bir
   * pazaryerinden okunan üründe böyle bir bilgi yoktur ve alan boş kalır.
   *
   * Ne işe yarar: puan/yorum vermeyen kaynaklarda güven sinyalinin yerini
   * tutar. 72 mağazanın stokladığı bir ürün ile tek mağazada duran bir ürün
   * aynı ilgiyi görmüyor demektir (bkz. lib/recommendation/score.ts).
   */
  sellerCount?: number;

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
  /**
   * Arama sorgusunun nasıl kurulacağı. Belirtilmezse `"modifiers"`.
   *
   *   modifiers — tercihler arama terimine eklenir: "kablosuz oyuncu mouse".
   *               Pazaryeri arama motoru ilk eleme katmanıdır.
   *   plain     — yalnızca kategori terimi: "çocuk deniz gözlüğü".
   *
   * `plain` neden var: Akakçe uzun ifadelerde çöküyor. "çocuk deniz gözlüğü"
   * 32 isabetli ürün verirken "yüzme havuzu şeffaf cam çocuk deniz gözlüğü"
   * 1 alakasız ürün veriyor (ölçüm 2026-07-28) — kaynak sorguyu bir kategoriye
   * oturtamayınca kelime kelime eşleşmeye düşüyor. Bu kaynaklarda eleme arama
   * kutusunda değil, dönen liste üzerinde yapılır (bkz. lib/chat/select.ts).
   */
  queryStyle?: "modifiers" | "plain";
  /**
   * Arama sorgusunu çalıştırır ve ürünleri döndürür.
   *
   * @param page 1'den başlayan sayfa numarası. Havuzu derinleştirmenin ölçülmüş
   *             en etkili yolu budur: aynı sorgunun 3 sayfası 111 benzersiz ürün
   *             veriyor (çakışma yalnızca 3), oysa aynı ürünü farklı kelimelerle
   *             aramak neredeyse hiç yeni sonuç getirmiyor (ölçüm 2026-07-28).
   */
  search(
    query: string,
    signal: AbortSignal,
    page: number,
  ): Promise<ScrapedProduct[]>;
}
