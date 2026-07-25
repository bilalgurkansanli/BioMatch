import type { CatalogProduct } from "@/lib/products/catalog";
import { clamp } from "@/lib/utils";
import type { RecommendedProduct } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Fiyat / Performans (F/P) skorlama motoru
 * ---------------------------------------------------------------------------
 * Skor, aday ürün kümesi İÇİNDE normalize edilerek hesaplanır. Yani bir ürünün
 * skoru mutlak değil, "bu karşılaştırmadaki diğerlerine göre" anlamına gelir.
 * Bu yüzden skor `ProductCache`'e yazılmaz (bkz. prisma/schema.prisma notu).
 *
 * Üç bileşen üzerinden çalışır:
 *
 *   1. FİYAT      — ucuz olan kazanır, küme içinde min-max normalize edilir.
 *   2. KALİTE     — yorum puanı, Bayes kaydırmasıyla düzeltilir.
 *   3. GÜVEN      — yorum sayısı, logaritmik doygunlukla ölçeklenir.
 *
 * Neden ham "puan / fiyat" oranı değil?
 * Bu oran her zaman en ucuz ürünü kazandırır: 189 TL'lik 3.6 puanlı bir mouse,
 * 3.299 TL'lik 4.7 puanlı bir mouse'u ezer. Ağırlıklı toplam ise kullanıcının
 * önceliğini (bütçe mi, performans mı) doğrudan ağırlıklara yansıtmayı sağlar.
 * ---------------------------------------------------------------------------
 */

/** Kullanıcının bütçe/performans önceliği. */
export type PriorityMode = "budget" | "balanced" | "performance";

interface Weights {
  price: number;
  quality: number;
  confidence: number;
}

/**
 * Ağırlıklar her modda 1.0'a tamamlanır; böylece skor [0, 1] aralığında kalır.
 * Bütçe odağında fiyat, performans odağında kalite baskın olur.
 */
const WEIGHTS: Record<PriorityMode, Weights> = {
  budget: { price: 0.55, quality: 0.3, confidence: 0.15 },
  balanced: { price: 0.35, quality: 0.45, confidence: 0.2 },
  performance: { price: 0.15, quality: 0.6, confidence: 0.25 },
};

/**
 * Bayes kaydırmasının güven eşiği: bir ürünün kendi puanının, küme ortalaması
 * yerine geçerli sayılması için gereken yorum sayısı.
 *
 * 3 yorumlu 5.0 puanlı ürün ile 12.000 yorumlu 4.6 puanlı ürünü aynı kefeye
 * koymamak için gerekli. m=50'de 50 yorumlu bir ürünün puanı %50 kendi
 * puanından, %50 küme ortalamasından oluşur.
 */
const CONFIDENCE_THRESHOLD = 50;

/** Skor dökümü — arayüzde ve gerekçe metninde kullanılır. */
export interface ScoreBreakdown {
  price: number;
  quality: number;
  confidence: number;
  /** Ağırlıklı toplam, 0–1. */
  total: number;
  /** Bayes ile düzeltilmiş puan (0–5), gerekçe metninde gösterilir. */
  adjustedRating: number;
}

export interface ScoredProduct {
  product: CatalogProduct;
  breakdown: ScoreBreakdown;
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

/**
 * Değeri kümedeki min-max aralığına göre [0, 1]'e taşır.
 * Tüm değerler eşitse ayırt edici değildir; herkese 1 verilir (sıralamayı
 * etkilemez, ama düşük skor gibi görünmesini de engeller).
 */
function normalize(value: number, min: number, max: number): number {
  if (max - min < Number.EPSILON) return 1;
  return clamp((value - min) / (max - min), 0, 1);
}

/**
 * Aynı ürünün farklı pazaryerlerindeki listelerini tekilleştirir ve
 * EN UCUZ satıcıyı bırakır.
 *
 * Bu bir fiyat karşılaştırma uygulamasının temel davranışıdır: kullanıcıya
 * "en iyi 3 ürün" derken aynı mouse'u üç farklı siteden göstermek işe yaramaz.
 */
/**
 * Varyantı belirleyen kelimeler. Bunlar anahtara girmezse "G502 X Lightspeed"
 * ile "G502 Hero" aynı ürün sanılır ve biri kaybolur.
 */
const VARIANT_WORDS =
  /\b(pro|plus|max|ultra|lite|mini|hero|lightspeed|hyperspeed|elite|air|nova|gen\s?\d)\b/g;

/**
 * Renk kelimeleri anahtardan ATILIR: aynı kulaklığın siyah/beyaz/mavi
 * listelemeleri ayrı ürün sayılırsa kullanıcıya "3 farklı öneri" diye tek bir
 * ürünün üç rengi gösterilir.
 */
const COLOR_WORDS =
  /\b(siyah|beyaz|mavi|kırmızı|kirmizi|yeşil|yesil|gri|pembe|mor|sarı|sari|turuncu|lacivert|bej|krem|altın|altin|gümüş|gumus|bronz|antrasit|black|white|blue|red|green|grey|gray|pink|silver|gold)\b/g;

/**
 * Tekilleştirme anahtarı üretir.
 *
 * Canlı veride aynı ürün her pazaryerinde FARKLI başlıkla listelenir
 * ("Logitech M220 1000DPI Kablosuz Silent Sessiz Mouse Siyah 910-004878" vs
 * "Logitech M220 Sessiz Kablosuz Mouse"). Tam metin karşılaştırması bu yüzden
 * işe yaramaz; marka + model kodu + varyant kelimeleri kullanılır.
 *
 * Model kodu = hem harf hem rakam içeren ilk anlamlı token (m220, g502, xm5).
 *
 * Denge: anahtarı fazla gevşetmek FARKLI ürünleri birleştirir (kullanıcı bir
 * ürünü hiç görmez), fazla katı tutmak AYNI ürünü iki kez gösterir. İkincisi
 * daha az zararlı olduğu için varyant kelimeleri anahtara dahil edilir.
 */
function productKey(product: CatalogProduct): string {
  const brand = (product.brand ?? "").toLocaleLowerCase("tr-TR");
  const title = product.name.toLocaleLowerCase("tr-TR");
  const colorless = title.replaceAll(COLOR_WORDS, " ");

  const tokens = colorless.split(/[^0-9a-zçğıöşü-]+/i).filter(Boolean);
  const modelCode = tokens.find(
    (token) =>
      token.length >= 3 && /[a-zçğıöşü]/i.test(token) && /\d/.test(token),
  );

  const identity =
    modelCode ??
    // Model kodu yoksa ilk 3 anlamlı kelime. 3 seçildi çünkü pazaryerleri
    // başlığın kuyruğuna farklı pazarlama kelimeleri ekliyor
    // ("... Bluetooth Kulaklık" vs "... Kulakiçi Kulaklık TWS").
    tokens
      .filter((token) => token.length >= 3)
      .slice(0, 3)
      .join("-");

  const variants = [...colorless.matchAll(VARIANT_WORDS)]
    .map((match) => match[1].replaceAll(/\s+/g, ""))
    .sort()
    .join("-");

  return `${brand}::${identity}::${variants}`;
}

/**
 * Yorum sayısı düşük ürünleri eler.
 *
 * Neden gerekli: canlı veride 9 yorumlu, 5,0 puanlı bilinmeyen bir ürün
 * ilk sıraya çıkabiliyor. Bayes kaydırması bu puanı küme ortalamasına doğru
 * çekiyor ama tek başına yetmiyor — küme ortalaması da düşükse "en yüksek
 * düzeltilmiş puan" yine o ürün oluyor.
 *
 * Eleme yalnızca geriye YETERİNCE ürün kalıyorsa uygulanır: az yorumlu ama
 * gerçek bir ürünü göstermek, hiç sonuç göstermemekten iyidir.
 */
/** Güvenilirlik eşikleri, sıkıdan gevşeğe denenir. */
const REVIEW_THRESHOLDS = [20, 5, 1];

/** Bu puanın altındaki ürün hiçbir koşulda önerilmez. */
const MIN_ACCEPTABLE_RATING = 2.5;

function filterLowConfidence(products: CatalogProduct[]): CatalogProduct[] {
  /**
   * Açıkça kötü puanlı ürünler koşulsuz elenir. Puanı olmayan (null) ürün
   * elenmez — "henüz puanlanmamış" ile "kötü" aynı şey değildir.
   */
  const acceptable = products.filter(
    (product) =>
      product.rating === null || product.rating >= MIN_ACCEPTABLE_RATING,
  );

  /**
   * Yorum sayısı eşiği kademeli uygulanır: en sıkı eşikte yeterli aday varsa
   * o kullanılır, yoksa eşik gevşetilir.
   *
   * Neden gerekli: canlı veride 1 yorumlu, 5,0 puanlı bilinmeyen bir ürün ilk
   * sıraya çıkabiliyor. Bayes kaydırması tek başına yetmiyor — küme ortalaması
   * da düşükse "en yüksek düzeltilmiş puan" yine o ürün oluyor.
   *
   * Kademeli olmasının sebebi: niş kategorilerde hiçbir ürün 20 yoruma
   * ulaşmayabilir. Az yorumlu gerçek bir ürünü göstermek, hiç sonuç
   * göstermemekten iyidir.
   */
  for (const threshold of REVIEW_THRESHOLDS) {
    const trusted = acceptable.filter(
      (product) => product.reviewCount >= threshold,
    );
    if (trusted.length >= 3) return trusted;
  }

  return acceptable.length > 0 ? acceptable : products;
}

function dedupeByModel(products: CatalogProduct[]): CatalogProduct[] {
  const cheapestByModel = new Map<string, CatalogProduct>();

  for (const product of products) {
    const key = productKey(product);
    const existing = cheapestByModel.get(key);

    if (!existing || product.price < existing.price) {
      cheapestByModel.set(key, product);
    }
  }

  return [...cheapestByModel.values()];
}

// ---------------------------------------------------------------------------
// Skorlama
// ---------------------------------------------------------------------------

/**
 * Aday ürünleri F/P skoruna göre puanlar ve büyükten küçüğe sıralar.
 *
 * @param candidates Filtrelenmiş aday ürünler (bkz. `fetchProducts`).
 * @param priority   Kullanıcının bütçe/performans önceliği.
 */
export function scoreProducts(
  candidates: CatalogProduct[],
  priority: PriorityMode = "balanced",
): ScoredProduct[] {
  const products = filterLowConfidence(dedupeByModel(candidates));
  if (products.length === 0) return [];

  const weights = WEIGHTS[priority];

  const prices = products.map((product) => product.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);

  // Bayes kaydırmasının çekim merkezi: kümedeki puanlı ürünlerin ortalaması.
  const rated = products.filter((product) => product.rating !== null);
  const meanRating =
    rated.length > 0
      ? rated.reduce((sum, product) => sum + (product.rating ?? 0), 0) /
        rated.length
      : 4.0; // hiç puanlı ürün yoksa nötr varsayım

  // Logaritmik doygunluğun tavanı: en çok yorum alan ürün.
  const maxReviewCount = Math.max(
    ...products.map((product) => product.reviewCount),
    1,
  );
  const logMaxReviews = Math.log1p(maxReviewCount);

  // Kalite bileşenini küme içinde normalize edebilmek için önce hepsini hesapla.
  const adjustedRatings = products.map((product) => {
    const votes = product.reviewCount;
    const rating = product.rating ?? meanRating;

    // IMDb tarzı ağırlıklı puan: yorum sayısı arttıkça ürünün kendi puanına,
    // azaldıkça küme ortalamasına yaklaşır.
    return (
      (votes / (votes + CONFIDENCE_THRESHOLD)) * rating +
      (CONFIDENCE_THRESHOLD / (votes + CONFIDENCE_THRESHOLD)) * meanRating
    );
  });

  const minAdjusted = Math.min(...adjustedRatings);
  const maxAdjusted = Math.max(...adjustedRatings);

  const scored: ScoredProduct[] = products.map((product, index) => {
    // 1. Fiyat: ucuz olan yüksek skor alır (ters normalizasyon).
    const price = 1 - normalize(product.price, minPrice, maxPrice);

    // 2. Kalite: düzeltilmiş puanın küme içindeki konumu.
    const adjustedRating = adjustedRatings[index];
    const quality = normalize(adjustedRating, minAdjusted, maxAdjusted);

    // 3. Güven: logaritmik doygunluk. 10.000 yorumlu ürün, 1.000 yorumluya
    //    10 kat değil, yalnızca ~1.3 kat üstünlük kurar.
    const confidence =
      logMaxReviews > 0 ? Math.log1p(product.reviewCount) / logMaxReviews : 0;

    const total = clamp(
      weights.price * price +
        weights.quality * quality +
        weights.confidence * confidence,
      0,
      1,
    );

    return {
      product,
      breakdown: { price, quality, confidence, total, adjustedRating },
    };
  });

  return scored.sort((a, b) => b.breakdown.total - a.breakdown.total);
}

// ---------------------------------------------------------------------------
// Sunum katmanına dönüştürme
// ---------------------------------------------------------------------------

/**
 * Bir ürünün neden önerildiğini tek cümleyle açıklar.
 *
 * Bilinçli olarak LLM kullanılmıyor: gerekçe gerçekten hesaplanmış sayılara
 * dayanmalı; üretilen metin uydurma bir üstünlük iddia edemez.
 *
 * Karşılaştırma GÖSTERİLEN küme içinde yapılır — "listedeki en ucuz" derken
 * kullanıcının gördüğü liste kastedilir. Ürün hiçbir boyutta lider değilse
 * üstünlük iddia edilmez, sadece nötr bir tanım verilir.
 */
function buildReason(
  scored: ScoredProduct,
  rank: number,
  shown: ScoredProduct[],
): string {
  const { breakdown, product } = scored;

  if (rank === 1) {
    return "Fiyat, puan ve yorum sayısı birlikte değerlendirildiğinde listedeki en dengeli seçenek.";
  }

  const isCheapest =
    product.price === Math.min(...shown.map((entry) => entry.product.price));
  if (isCheapest) {
    return "Listedeki en uygun fiyatlı seçenek; bütçeyi zorlamadan iş görür.";
  }

  const isTopRated =
    breakdown.adjustedRating ===
    Math.max(...shown.map((entry) => entry.breakdown.adjustedRating));
  if (isTopRated) {
    return `Listedeki en yüksek puanlı seçenek (düzeltilmiş puan ${breakdown.adjustedRating.toFixed(1)}).`;
  }

  const isMostReviewed =
    product.reviewCount ===
    Math.max(...shown.map((entry) => entry.product.reviewCount));
  if (isMostReviewed) {
    return "Listedeki en çok denenmiş model; yorum sayısı en yüksek olan seçenek.";
  }

  // Hiçbir boyutta lider değil: iddia yok, sadece tanım.
  return `${breakdown.adjustedRating.toFixed(1)} düzeltilmiş puanla bu bütçedeki dengeli alternatif.`;
}

/**
 * Skorlanmış ürünleri arayüzün beklediği `RecommendedProduct` şekline çevirir.
 *
 * @param limit Kaç ürün döndürüleceği (varsayılan 3).
 */
export function toRecommendations(
  scored: ScoredProduct[],
  limit = 3,
): RecommendedProduct[] {
  const shown = scored.slice(0, limit);

  return shown.map((entry, index) => {
    const { product, breakdown } = entry;
    const rank = index + 1;

    return {
      id: `${product.marketplace}:${product.externalId}`,
      name: product.name,
      brand: product.brand,
      marketplace: product.marketplace,
      imageUrl: product.imageUrl,
      productUrl: product.productUrl,
      price: product.price,
      rating: product.rating,
      reviewCount: product.reviewCount,
      fpScore: Number(breakdown.total.toFixed(4)),
      rank,
      reason: buildReason(entry, rank, shown),
      specs: product.specs,
    };
  });
}
