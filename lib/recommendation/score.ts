import type { CatalogProduct } from "@/lib/products/catalog";
import { isKnownBrand } from "@/lib/products/scrapers/parse";
import { clamp } from "@/lib/utils";
import type { Marketplace, RecommendedProduct } from "@/types/chat";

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

/**
 * Gösterilen ürün sayısının alt ve üst sınırı — TEK KAYNAK.
 *
 * Sayı SABİT DEĞİL, kaliteye göre değişir: elde altı tane gerçekten iyi ürün
 * varsa altısı da gösterilir, üç tanesi ayakta kalıyorsa üçü. Seçimi asistanın
 * seçim katmanı yapar (bkz. lib/chat/select.ts).
 *
 * Neden sabit bir sayı yanlıştı: 5'e sabitlenmiş liste ya listeyi doldurmak
 * için zayıf ürün ekletiyordu ya da altıncı iyi ürünü kesiyordu. İkisi de
 * kullanıcıya yalan söylemenin bir biçimi.
 *
 * Alt sınırın 3 olması bilinçli: iki ürün "karşılaştırma" hissi vermiyor,
 * tek ürün ise tavsiye değil dayatma olur. Havuzda 3'ten az aday varsa eldeki
 * kadarı gösterilir — az göstermek, uydurmaktan iyidir.
 */
export const MIN_RECOMMENDATIONS = 3;
export const MAX_RECOMMENDATIONS = 6;

/**
 * Kullanıcı AÇIKÇA sayı istediğinde ("10 tane göster") izin verilen tavan.
 *
 * Otomatik aralık (3–6) kullanıcının isteğini bağlamaz — "1 tane yeter" diyene
 * üç ürün göstermek onu dinlememektir. Ama sınırsız da değil: liste uzadıkça
 * hem sohbet okunmaz hâle gelir hem de seçim katmanına giden jeton artar.
 */
export const MAX_REQUESTED_RECOMMENDATIONS = 10;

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
/**
 * Ağırlıklar DIŞARI AÇIK: skorlama yöntemi sayfası (app/skor) bunları render
 * ediyor. Sayfaya elle yazılsaydı, ağırlıklar değiştiğinde yayımlanmış açıklama
 * sessizce yanlışa döner ve bunu kimse fark etmezdi.
 */
export const WEIGHTS: Record<PriorityMode, Weights> = {
  budget: { price: 0.55, quality: 0.3, confidence: 0.15 },
  balanced: { price: 0.35, quality: 0.45, confidence: 0.2 },
  performance: { price: 0.15, quality: 0.6, confidence: 0.25 },
};

/**
 * Hiçbir adayın puanı yokken kullanılan ağırlıklar.
 *
 * Akakçe puan ve yorum yayımlamıyor (bkz. scrapers/akakce.ts). Kalite bileşeni
 * o kümede HERKESE aynı değeri verir — Bayes kaydırması puanı olmayan ürünü
 * küme ortalamasına eşitler, ortalama da tek girdi olduğu için sabittir. Yani
 * `WEIGHTS` kullanılsaydı skorun %45'i sıralamada hiçbir ayrım yaratmadan
 * harcanır, geriye kalan %55 fiyat ile %20 güven arasındaki denge de bozulurdu.
 *
 * Kalitenin payı fiyat ile güvene dağıtılır. "Güven" burada YORUM değil SATICI
 * sayısıdır: 90 mağazanın stokladığı bir model ile tek mağazada duran bir
 * model aynı piyasa onayını görmemiştir. Elimizdeki tek kalite göstergesi bu,
 * bu yüzden performans önceliğinde ağırlığı en yükseğe çıkar.
 */
export const WEIGHTS_WITHOUT_RATINGS: Record<PriorityMode, Weights> = {
  budget: { price: 0.7, quality: 0, confidence: 0.3 },
  balanced: { price: 0.5, quality: 0, confidence: 0.5 },
  performance: { price: 0.25, quality: 0, confidence: 0.75 },
};

/**
 * Güven bileşeninin girdisi: yorum sayısı, yoksa satıcı sayısı.
 *
 * Küme genelinde TEK BİR ölçü seçilir, ürün ürün karıştırılmaz — birinin
 * 12.000 yorumu ile diğerinin 90 mağazası aynı eksende karşılaştırılamaz.
 */
function trustSignal(products: CatalogProduct[]): (product: CatalogProduct) => number {
  const hasReviews = products.some((product) => product.reviewCount > 0);

  return hasReviews
    ? (product) => product.reviewCount
    : (product) => product.sellerCount ?? 0;
}

/**
 * Bayes kaydırmasının güven eşiği: bir ürünün kendi puanının, küme ortalaması
 * yerine geçerli sayılması için gereken yorum sayısı.
 *
 * 3 yorumlu 5.0 puanlı ürün ile 12.000 yorumlu 4.6 puanlı ürünü aynı kefeye
 * koymamak için gerekli. m=50'de 50 yorumlu bir ürünün puanı %50 kendi
 * puanından, %50 küme ortalamasından oluşur.
 */
export const CONFIDENCE_THRESHOLD = 50;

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
 * "en iyi 5 ürün" derken aynı mouse'u beş farklı siteden göstermek işe yaramaz.
 */
/**
 * Varyantı belirleyen kelimeler. Bunlar anahtara girmezse "G502 X Lightspeed"
 * ile "G502 Hero" aynı ürün sanılır ve biri kaybolur.
 */
const VARIANT_WORDS =
  /\b(pro|plus|max|ultra|lite|mini|hero|lightspeed|hyperspeed|elite|air|nova|gen\s?\d)\b/g;

/**
 * Renk kelimeleri anahtardan ATILIR: aynı kulaklığın siyah/beyaz/mavi
 * listelemeleri ayrı ürün sayılırsa kullanıcıya "5 farklı öneri" diye tek bir
 * ürünün beş rengi gösterilir.
 */
const COLOR_WORDS =
  /\b(siyah|beyaz|mavi|kırmızı|kirmizi|yeşil|yesil|gri|pembe|mor|sarı|sari|turuncu|lacivert|bej|krem|altın|altin|gümüş|gumus|bronz|antrasit|black|white|blue|red|green|grey|gray|pink|silver|gold)\b/g;

/**
 * Ürünün karşılaştırmaya hazır imzası.
 *
 * Canlı veride aynı ürün FARKLI başlıklarla listelenir — hem pazaryerleri
 * arasında hem de aynı pazaryerindeki farklı satıcılar arasında:
 *
 *   "The One Junior Buğu Önleyici Yüzme Gözlüğü"
 *   "Misda Store The One Junior Buğu Önleyici Yüzme Gözlüğü"
 *
 * Bu yüzden SABİT bir anahtar üretilemez: satıcı adı başa eklendiğinde hem
 * "ilk kelime = marka" hem de "ilk 3 kelime = kimlik" varsayımı kayar.
 * Karşılaştırma bunun yerine `isSameProduct` ile çift çift yapılır.
 */
interface ProductSignature {
  product: CatalogProduct;
  /** Yalnızca DOĞRULANMIŞ marka; tahmin edilen (satıcı olabilir) boş kalır. */
  brand: string;
  /** Hem harf hem rakam içeren ilk anlamlı token: m220, g502, xm5. */
  modelCode: string | null;
  /** pro/plus/max… — aynı model kodunun ayrı sürümleri. */
  variants: string;
  /**
   * Başlıkta geçen SAYILAR, sıralı ve birleştirilmiş.
   *
   * Ürünü ayıran şey çoğu zaman burada saklı: gözlük numarası (-2,5 / -9),
   * beden, kapasite, kişi sayısı, model numarası. Kelime kümesi bu farkı
   * yakalayamıyor — "Mad Wave Envy Numaralı Yüzme Gözlüğü (-2.5)" ile aynı
   * ürünün (-9)'u yedi kelimenin altısını paylaşıyor ve kapsama oranı 0,86
   * çıkıyor; eşiğin (0,85) hemen üstünde, yani birleşiyorlar. Canlıda bunun
   * sonucu üç ayrı numaralı gözlüğün tek ürüne inmesiydi (2026-07-28).
   */
  numbers: string;
  /** Renkleri atılmış, anlamlı kelimelerden oluşan küme. */
  tokens: Set<string>;
}

function signatureOf(product: CatalogProduct): ProductSignature {
  const colorless = product.name
    .toLocaleLowerCase("tr-TR")
    .replaceAll(COLOR_WORDS, " ");

  const rawTokens = colorless.split(/[^0-9a-zçğıöşü-]+/i).filter(Boolean);

  return {
    product,
    brand: isKnownBrand(product.brand)
      ? product.brand!.toLocaleLowerCase("tr-TR")
      : "",
    modelCode:
      rawTokens.find(
        (token) =>
          token.length >= 3 && /[a-zçğıöşü]/i.test(token) && /\d/.test(token),
      ) ?? null,
    variants: [...colorless.matchAll(VARIANT_WORDS)]
      .map((match) => match[1].replaceAll(/\s+/g, ""))
      .sort()
      .join("-"),
    /**
     * Rakam içeren her token. Sıralanır çünkü "(-2.5)" başlıkta "-2" ve "5"
     * olarak iki parçaya bölünüyor; sıra bağımlılığı gereksiz fark üretirdi.
     */
    numbers: rawTokens
      .filter((token) => /\d/.test(token))
      .sort()
      .join(" "),
    /**
     * Sayılar kısa da olsa TUTULUR: "2 kişilik" ile "4 kişilik" kamp
     * sandalyesini ayıran tek işaret o rakamdır. Uzunluk eşiğine takılsalardı
     * iki ayrı ürün tek ürün sanılırdı.
     */
    tokens: new Set(
      rawTokens.filter((token) => token.length >= 3 || /^\d+$/.test(token)),
    ),
  };
}

/**
 * Kısa başlığın kelimelerinin ne kadarı uzun başlıkta geçiyor.
 *
 * Jaccard yerine kapsama oranı kullanılıyor: satıcı adı eklendiğinde uzun
 * başlık şişer, Jaccard düşer ve eşleşme kaçar. Kapsama oranı ortak çekirdeğe
 * bakar, bu yüzden önek eklemelerine dayanıklıdır.
 */
function containment(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size === 0) return 0;

  let common = 0;
  for (const token of small) if (large.has(token)) common += 1;

  return common / small.size;
}

/** Ortak çekirdeğin anlamlı sayılması için gereken en az kelime sayısı. */
const MIN_TOKENS_FOR_MATCH = 4;

/** Kelime kümesi eşleşmesinin aynı ürün sayılması için gereken oran. */
const SAME_PRODUCT_CONTAINMENT = 0.85;

/**
 * İki listeleme aynı ürünü mü gösteriyor?
 *
 * KESİN AYIRICI: model kodları. İkisinde de model kodu varsa karar yalnızca
 * ona ve varyant kelimelerine göre verilir; başlıkların ne kadar benzediği
 * önemli değildir. "Logitech G305 Kablosuz Oyuncu Mouse" ile "Logitech G502
 * Kablosuz Oyuncu Mouse" tek kelime dışında aynıdır ama ayrı ürünlerdir —
 * yalnızca kelime benzerliğine bakan bir ölçüt bunları birleştirirdi.
 *
 * Model kodu yoksa kapsama oranına düşülür. Eşik yüksek (0,85) ve en az 4
 * kelimelik ortak çekirdek şartı var: kısa, jenerik başlıkların birbirine
 * karışması, aynı ürünün iki kez görünmesinden daha zararlıdır.
 */
function isSameProduct(a: ProductSignature, b: ProductSignature): boolean {
  // Doğrulanmış markalar çelişiyorsa ayrı ürünlerdir.
  if (a.brand && b.brand && a.brand !== b.brand) return false;

  if (a.modelCode && b.modelCode) {
    return a.modelCode === b.modelCode && a.variants === b.variants;
  }

  /**
   * İKİSİNDE DE sayı varsa ve sayılar farklıysa ayrı ürünlerdir.
   *
   * "İkisinde de" şartı önemli: bir başlıkta sayı olup diğerinde olmaması
   * (satıcının model numarasını yazmaması) fark değil, eksiklik olabilir —
   * o durumda kelime kapsamasına düşülür.
   */
  if (a.numbers && b.numbers && a.numbers !== b.numbers) return false;

  if (a.variants !== b.variants) return false;
  if (Math.min(a.tokens.size, b.tokens.size) < MIN_TOKENS_FOR_MATCH) return false;

  return containment(a.tokens, b.tokens) >= SAME_PRODUCT_CONTAINMENT;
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

/**
 * Yorum verisi olmayan kaynaklarda kullanılan satıcı sayısı eşikleri.
 *
 * Sayılar yorum eşiklerinden çok daha küçük çünkü ölçek farklı: popüler bir
 * ürünün 12.000 yorumu olabilir ama Türkiye'de onu satan mağaza sayısı nadiren
 * 100'ü geçer. Ölçülen dağılımda (2026-07-28) tipik bir kategoride ürünlerin
 * yarısı tek mağazada duruyor; 10+ mağaza gerçekten ayırt edici bir üst dilim.
 */
const SELLER_THRESHOLDS = [10, 5, 2];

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
   *
   * "Yeterli" ölçüsü gösterilecek ürün sayısıdır: 5 ürün göstereceksek 5 aday
   * bırakan en sıkı eşiği seçeriz. Sabit 3 yazılırsa filtre 3 adayda durur ve
   * gösterim limiti kaç olursa olsun kullanıcı 3 ürün görür.
   */
  /**
   * Ölçü küme genelinde seçilir: yorum varsa yorum sayısı, yoksa satıcı
   * sayısı. Eşikler de o ölçüye ait olanlardır — yorum eşiğini (20) satıcı
   * sayısına uygulamak, hemen her kategoride tüm adayları elerdi.
   */
  const hasReviews = acceptable.some((product) => product.reviewCount > 0);
  const thresholds = hasReviews ? REVIEW_THRESHOLDS : SELLER_THRESHOLDS;
  const trustOf = trustSignal(acceptable);

  for (const threshold of thresholds) {
    const trusted = acceptable.filter((product) => trustOf(product) >= threshold);
    if (trusted.length >= MAX_RECOMMENDATIONS) return trusted;
  }

  return acceptable.length > 0 ? acceptable : products;
}

function dedupeByModel(products: CatalogProduct[]): CatalogProduct[] {
  /**
   * 1. Aynı listeleme. Çoklu sorgu genişletmesiyle birlikte aynı ürün birden
   *    fazla arama sonucundan gelebiliyor; bu ucuz eleme ikinci aşamanın
   *    karşılaştırma sayısını da düşürür.
   */
  const byListing = new Map<string, CatalogProduct>();
  for (const product of products) {
    const id = recommendationId(product);
    const existing = byListing.get(id);
    if (!existing || product.price < existing.price) byListing.set(id, product);
  }

  /**
   * 2. Aynı ürünün farklı başlıkları. İmzalar bir kez hesaplanır; karşılaştırma
   *    çift çift yapıldığı için her üründe yeniden üretmek pahalı olurdu.
   */
  const kept: ProductSignature[] = [];
  /** Her kazanan için aynı ürünün diğer mağazalardaki listelemeleri. */
  const offers = new Map<number, CatalogProduct[]>();

  for (const product of byListing.values()) {
    const signature = signatureOf(product);
    const match = kept.findIndex((other) => isSameProduct(signature, other));

    if (match < 0) {
      kept.push(signature);
      continue;
    }

    const group = offers.get(match) ?? [];

    // Aynı ürün: en ucuz satıcı kalır, yenilen taraf teklif olarak saklanır.
    if (product.price < kept[match].product.price) {
      group.push(kept[match].product);
      kept[match] = signature;
    } else {
      group.push(product);
    }

    offers.set(match, group);
  }

  return kept.map((signature, index) => {
    const group = offers.get(index);
    if (!group?.length) return signature.product;

    /**
     * Aynı pazaryerinden birden fazla satıcı çıkabiliyor; kullanıcıya
     * "MediaMarkt'ta 3 farklı fiyat" demek işe yaramaz. Pazaryeri başına en
     * ucuzu bırakılır ve kazanan pazaryeri listeden düşer.
     */
    const cheapestPerMarketplace = new Map<Marketplace, CatalogProduct>();
    for (const offer of group) {
      if (offer.marketplace === signature.product.marketplace) continue;

      const existing = cheapestPerMarketplace.get(offer.marketplace);
      if (!existing || offer.price < existing.price) {
        cheapestPerMarketplace.set(offer.marketplace, offer);
      }
    }

    if (cheapestPerMarketplace.size === 0) return signature.product;

    return {
      ...signature.product,
      otherOffers: [...cheapestPerMarketplace.values()]
        .sort((a, b) => a.price - b.price)
        .map((offer) => ({
          marketplace: offer.marketplace,
          price: offer.price,
          productUrl: offer.productUrl,
        })),
    };
  });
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
  /**
   * Kullanıcının söylediği bütçe. Doluysa fiyat bileşeni "ucuz olan kazanır"
   * yerine "bütçeye YAKIN olan kazanır" hâline gelir.
   *
   * Neden gerekli: bütçe tabanı (bkz. fetch.ts) yeterli aday bırakmadığında
   * devre dışı kalıyor ve eski skorlama devreye giriyordu. Sonuç uç noktaydı —
   * 10.000 TL diyen kullanıcıya 278 TL'lik kulaklık öneriliyordu (gözlemlendi
   * 2026-07-28). Taban bir SÜZGEÇ, bu ise SIRALAMA; ikisi olmadan bütçe
   * havuz daraldığı anda tamamen unutuluyor.
   */
  budgetTarget: number | null = null,
): ScoredProduct[] {
  const products = filterLowConfidence(dedupeByModel(candidates));
  if (products.length === 0) return [];

  /**
   * Puanı olan tek bir aday bile varsa kalite bileşeni anlamlıdır; hiç yoksa
   * o payı fiyat ile güvene dağıtan tabloya geçilir.
   */
  const hasRatings = products.some((product) => product.rating !== null);
  const weights = (hasRatings ? WEIGHTS : WEIGHTS_WITHOUT_RATINGS)[priority];

  const trustOf = trustSignal(products);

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

  // Logaritmik doygunluğun tavanı: güven sinyali en yüksek olan ürün.
  const maxTrust = Math.max(...products.map(trustOf), 1);
  const logMaxTrust = Math.log1p(maxTrust);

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
    /**
     * 1. Fiyat.
     *
     * Bütçe verilmişse ölçü YAKINLIK: tam bütçede 1, bütçenin iki katında ya
     * da sıfıra yakınken 0. Bütçe yoksa eski davranış — ucuz olan kazanır.
     *
     * Bütçe önceliğinde de yakınlık kullanılır. "Bütçe benim için önemli"
     * demek "bütçemi yok say" demek değildir; öncelik ağırlıklara zaten
     * yansıyor (bkz. WEIGHTS).
     */
    const price =
      budgetTarget !== null && budgetTarget > 0
        ? 1 - clamp(Math.abs(product.price - budgetTarget) / budgetTarget, 0, 1)
        : 1 - normalize(product.price, minPrice, maxPrice);

    // 2. Kalite: düzeltilmiş puanın küme içindeki konumu.
    const adjustedRating = adjustedRatings[index];
    const quality = normalize(adjustedRating, minAdjusted, maxAdjusted);

    // 3. Güven: logaritmik doygunluk. 10.000 yorumlu ürün, 1.000 yorumluya
    //    10 kat değil, yalnızca ~1.3 kat üstünlük kurar. Aynı yumuşatma
    //    satıcı sayısı için de geçerli.
    const confidence =
      logMaxTrust > 0 ? Math.log1p(trustOf(product)) / logMaxTrust : 0;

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
/**
 * Bir boyutta üstünlük iddiası ancak ürün orada TEK BAŞINA lider ise yapılır.
 *
 * Beraberlikte iddia edilmez. Puanı olmayan ürünlerin düzeltilmiş puanı küme
 * ortalamasına eşitlendiği için niş kategorilerde üç ürün aynı anda "listedeki
 * en yüksek puanlı" diyebiliyordu — üçü de aynı değere sahip olduğu hâlde.
 */
function isSoleLeader(values: number[], value: number, target: number): boolean {
  return value === target && values.filter((other) => other === value).length === 1;
}

function buildReason(
  scored: ScoredProduct,
  rank: number,
  shown: ScoredProduct[],
): string {
  const { breakdown, product } = scored;

  /**
   * Gerekçe metni HANGİ VERİYE dayandığını doğru söylemek zorunda.
   *
   * Akakçe puan/yorum vermiyor; o kümede "yorum puanı ve yorum sayısı
   * değerlendirildi" demek düpedüz yanlış beyandı — hesaplanmamış bir şeyi
   * iddia ediyordu. Küme puanlıysa eski cümleler, değilse satıcı sayısına
   * dayanan cümleler kurulur.
   */
  const hasRatings = shown.some((entry) => entry.product.rating !== null);

  if (rank === 1) {
    return hasRatings
      ? "Fiyat, puan ve yorum sayısı birlikte değerlendirildiğinde listedeki en dengeli seçenek."
      : "Fiyatı ve kaç mağazada satıldığı birlikte değerlendirildiğinde listedeki en dengeli seçenek.";
  }

  const prices = shown.map((entry) => entry.product.price);
  if (isSoleLeader(prices, product.price, Math.min(...prices))) {
    return "Listedeki en uygun fiyatlı seçenek; bütçeyi zorlamadan iş görür.";
  }

  // --- Puansız küme (fiyat karşılaştırma kaynağı) ---------------------------
  if (!hasRatings) {
    const sellers = shown.map((entry) => entry.product.sellerCount ?? 0);
    const sellerCount = product.sellerCount ?? 0;

    if (sellerCount > 1 && isSoleLeader(sellers, sellerCount, Math.max(...sellers))) {
      return `Listede en çok mağazanın sattığı model (${sellerCount} satıcı); yaygın bulunuyor.`;
    }

    if (sellerCount > 1) {
      return `${sellerCount} farklı mağazada satılıyor; fiyatı da listenin üst sıralarında değil.`;
    }

    return "Tek mağazada bulunuyor; listeye fiyatı ve kategoriye uygunluğuyla girdi.";
  }

  /**
   * Puanı ya da yorumu olmayan ürün hakkında kalite iddiası KURULAMAZ.
   *
   * Bu ürünlerin `adjustedRating` değeri küme ortalamasına eşitlenir (Bayes
   * kaydırmasının nötr varsayımı). O değeri gerçek bir puanmış gibi sunmak,
   * hiç yorum almamış bir ürüne "listedeki en yüksek puanlı" dedirtiyordu.
   */
  if (product.rating === null || product.reviewCount === 0) {
    return "Henüz yorum almamış; listeye fiyatı ve kategoriye uygunluğuyla girdi.";
  }

  const ratings = shown.map((entry) => entry.breakdown.adjustedRating);
  if (isSoleLeader(ratings, breakdown.adjustedRating, Math.max(...ratings))) {
    return `Listedeki en yüksek puanlı seçenek (düzeltilmiş puan ${breakdown.adjustedRating.toFixed(1)}).`;
  }

  const reviews = shown.map((entry) => entry.product.reviewCount);
  if (isSoleLeader(reviews, product.reviewCount, Math.max(...reviews))) {
    return "Listedeki en çok denenmiş model; yorum sayısı en yüksek olan seçenek.";
  }

  /**
   * Hiçbir boyutta lider değil.
   *
   * 5 ürün gösterildiğinde bu dala birden fazla ürün düşüyor; hepsine aynı
   * cümleyi yazmak listeyi kopyala-yapıştır gösteriyordu. Onun yerine ürünün
   * KENDİ bileşenleri içinde en güçlü olanı söylenir.
   *
   * Bu bir üstünlük iddiası DEĞİL: "listenin en ucuzu" demiyoruz (zaten değil,
   * yukarıda elendi), "bu üründe fiyat tarafı ağır basıyor" diyoruz. Modülün
   * kuralı burada da geçerli — hesaplanmamış hiçbir şey iddia edilmez.
   */
  const components = [
    ["price", "fiyat tarafı"],
    ["quality", "yorum puanı"],
    ["confidence", "yorum sayısı"],
  ] as const;

  const leaning = components.reduce((best, entry) =>
    breakdown[entry[0]] > breakdown[best[0]] ? entry : best,
  )[1];

  return `Bu seçenekte ${leaning} ağır basıyor; düzeltilmiş puanı ${breakdown.adjustedRating.toFixed(1)}.`;
}

/**
 * Öneri kimliği.
 *
 * Oturumdaki "bu ürün gösterildi" takibi bu anahtarla yapılır, bu yüzden
 * `RecommendedProduct.id` ile birebir aynı üretilmelidir — iki yerde ayrı
 * kurulursa "başkalarını göster" hiçbir şeyi eleyemez.
 */
export function recommendationId(product: CatalogProduct): string {
  return `${product.marketplace}:${product.externalId}`;
}

/**
 * Skorlanmış ürünleri arayüzün beklediği `RecommendedProduct` şekline çevirir.
 *
 * @param limit Kaç ürün döndürüleceği (varsayılan `MAX_RECOMMENDATIONS`).
 *              Havuz daha küçükse eldeki kadarı döner — az ürün göstermek,
 *              hiç göstermemekten iyidir.
 */
export function toRecommendations(
  scored: ScoredProduct[],
  limit = MAX_RECOMMENDATIONS,
  /**
   * Ürün kimliğine göre gerekçe metinleri — asistanın seçim katmanı doldurur
   * (bkz. lib/chat/select.ts). Bir ürün için metin yoksa hesaplanmış gerekçeye
   * düşülür, böylece seçim katmanı olmadan da liste eksiksiz açıklanır.
   */
  reasons: Record<string, string> = {},
): RecommendedProduct[] {
  const shown = scored.slice(0, limit);

  return shown.map((entry, index) => {
    const { product, breakdown } = entry;
    const rank = index + 1;
    const id = recommendationId(product);

    return {
      id,
      name: product.name,
      brand: product.brand,
      marketplace: product.marketplace,
      imageUrl: product.imageUrl,
      productUrl: product.productUrl,
      price: product.price,
      /**
       * Fiyatın okunduğu an arayüze KADAR taşınıyor: kart bunu "Fiyat 2 saat
       * önce alındı" olarak gösteriyor. Tekilleştirmeden sonra kalan ürünün
       * kendi damgası kullanılıyor — gösterilen fiyat onun fiyatı.
       */
      fetchedAt: product.fetchedAt,
      rating: product.rating,
      reviewCount: product.reviewCount,
      sellerCount: product.sellerCount,
      fpScore: Number(breakdown.total.toFixed(4)),
      rank,
      reason: reasons[id] ?? buildReason(entry, rank, shown),
      specs: product.specs,
      otherOffers: product.otherOffers,
    };
  });
}
