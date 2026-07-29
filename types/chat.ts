/**
 * ---------------------------------------------------------------------------
 * Sohbet katmanının paylaşılan tipleri
 * ---------------------------------------------------------------------------
 * Bu dosya arayüz (Client Component) ile API rotası arasındaki sözleşmedir.
 *
 * Neden Prisma'nın ürettiği tipler doğrudan kullanılmıyor?
 * Prisma modelleri veritabanı şeklini tanımlar (Decimal, Date, ilişkiler).
 * Arayüzün ihtiyacı olan ise JSON üzerinden geçebilen düz bir yapıdır
 * (number, ISO string). Bu ayrım, şema değiştiğinde arayüzün otomatik
 * kırılmasını engeller ve Prisma çalışma zamanının tarayıcı paketine
 * sızmamasını garanti eder.
 *
 * Aşağıdaki union'lar prisma/schema.prisma içindeki enum'ları birebir yansıtır;
 * biri değişirse diğeri de güncellenmelidir.
 * ---------------------------------------------------------------------------
 */

/** Bkz. `MessageRole` — prisma/schema.prisma */
export type ChatRole = "USER" | "ASSISTANT" | "SYSTEM";

/** Bkz. `ConversationStage` — prisma/schema.prisma */
export type ConversationStage =
  | "GREETING"
  | "PRODUCT_TYPE"
  | "PRIORITIES"
  | "RECOMMENDATION"
  | "COMPLETED";

/** Bkz. `Marketplace` — prisma/schema.prisma */
export type Marketplace =
  | "TRENDYOL"
  | "HEPSIBURADA"
  | "AMAZON_TR"
  | "MEDIAMARKT"
  /**
   * Pazaryeri değil, fiyat karşılaştırma sitesi: bir Akakçe satırı tek ürünü
   * ve onu satan tüm mağazaların en ucuzunu temsil eder.
   */
  | "AKAKCE";

/**
 * Tavsiye motorunun döndürdüğü, arayüzde `ProductCard` olarak çizilen ürün.
 * Fiyat burada `number`'dır: Prisma'nın `Decimal` tipi JSON'a serileştirilirken
 * API katmanında sayıya çevrilir.
 */
export interface RecommendedProduct {
  id: string;
  name: string;
  brand: string | null;
  marketplace: Marketplace;

  imageUrl: string | null;
  /** Kullanıcıyı doğrudan satın alma sayfasına götüren link. */
  productUrl: string;

  /** TL cinsinden güncel fiyat. */
  price: number;
  /** 0.0 – 5.0 arası ortalama puan. Puanı yoksa null. */
  rating: number | null;
  reviewCount: number;
  /**
   * Ürünü satan mağaza sayısı — yalnızca fiyat karşılaştırma kaynaklarında
   * dolu. Puanı olmayan kaynaklarda kartın gösterebildiği tek güven sinyali.
   */
  sellerCount?: number;

  /** Aday ürün kümesi içinde normalize edilmiş F/P skoru (0–1). */
  fpScore: number;
  /** Sıralamadaki yeri; 1'den başlar. Kaç ürün gösterileceği için bkz.
   * `MIN_RECOMMENDATIONS` / `MAX_RECOMMENDATIONS` — lib/recommendation/score.ts */
  rank: number;

  /** Asistanın bu ürünü neden seçtiğine dair kısa gerekçe. */
  reason?: string;
  /** Kategoriye özel teknik özellikler; kartta rozet olarak gösterilir. */
  specs?: Record<string, string | number>;

  /**
   * AYNI ürünün diğer pazaryerlerindeki daha pahalı fiyatları, ucuzdan pahalıya.
   *
   * Uygulamanın "en ucuz nerede" vaadinin karşılığı: `price` kazanan fiyat,
   * bu liste de karşılaştırıldığı fiyatlar. Boşsa ürün tek mağazada bulundu.
   */
  otherOffers?: { marketplace: Marketplace; price: number; productUrl: string }[];
}

/**
 * Arayüzde çizilen tek bir mesaj.
 * `SYSTEM` rolündeki mesajlar kullanıcıya gösterilmez.
 */
export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  /**
   * ISO 8601 zaman damgası. Sunucudan gelen her mesajda doludur.
   *
   * Opsiyoneldir çünkü sunucuda çizilen açılış mesajının zamanı yoktur:
   * sayfa statik olarak ön-render edildiğinden oraya yazılacak tek değer
   * "derleme anı" olurdu ve kullanıcıya yanlış saat gösterirdi.
   */
  createdAt?: string;

  /**
   * Yalnızca tavsiye mesajlarında dolu olur.
   *
   * Uzunluk SABİT DEĞİLDİR: kullanıcı açıkça bir sayı istemediyse
   * `MIN_RECOMMENDATIONS`–`MAX_RECOMMENDATIONS` arasında, elde kaç tane
   * gerçekten iyi ürün olduğuna göre değişir. Aday havuzu küçükse alt sınırın
   * da altına inebilir.
   */
  recommendations?: RecommendedProduct[];
  /** Kullanıcıya tek tıkla cevap verdiren hazır seçenekler. */
  quickReplies?: string[];
}

/** `POST /api/chat` istek gövdesi. */
export interface ChatRequestBody {
  /** İlk mesajda null; sunucu yeni oturum açıp kimliğini geri döndürür. */
  sessionId: string | null;
  message: string;
  /**
   * "Geçici sohbet" — oturum kullanıcının geçmiş listesinde görünmez.
   *
   * YALNIZCA oturum kurulurken (`sessionId === null`) dikkate alınır; var olan
   * bir sohbeti sonradan geçiciye çevirmek, kullanıcının zaten gördüğü
   * geçmişten sessizce satır silmek olurdu.
   *
   * Not: bu alan "sunucuda tutulmuyor" ANLAMINA GELMEZ — bkz. types/chat.ts
   * yorumları ve prisma/schema.prisma, `isTemporary`.
   */
  temporary?: boolean;
}

/** `POST /api/chat` başarılı yanıt gövdesi. */
export interface ChatResponseBody {
  sessionId: string;
  /** Durum makinesinin bu turdan sonraki aşaması. */
  stage: ConversationStage;
  /** Asistanın ürettiği yanıt. */
  message: ChatMessage;
  /**
   * Bu mesaj kota yüzünden reddedildiyse true.
   *
   * Yanıt yine 200'dür ve asistan mesajı taşır — sohbet kesilmez, kullanıcı
   * hakkının bittiğini bir hata ekranından değil asistandan öğrenir.
   */
  quotaExhausted?: boolean;
  /**
   * Bir sonraki mesaj kesin reddedilecekse true — arayüz yazma alanını kapatır.
   *
   * `quotaExhausted` ile farkı ZAMANLAMA: o, "bu mesaj reddedildi" demek;
   * bu ise "bundan sonrası da reddedilecek". Misafir ürün listesini aldığı
   * turda yanıt başarılıdır (`quotaExhausted` yoktur) ama `locked` gelir.
   *
   * Bir GÖSTERİM bilgisidir, güvenlik sınırı değil: gerçek kapı sunucuda
   * (bkz. app/api/chat/route.ts, "ERKEN KAPI"). İstemcinin bunu yok sayması
   * yalnızca 200 dönen bir "hakkın doldu" mesajı getirir.
   */
  locked?: boolean;
  /**
   * Sohbetin başlığı — konuşulan ürün kategorisinin okunur adı ("oyuncu
   * mouse"). Başlıkta ortada gösterilir.
   *
   * KATEGORİ PLANINDAN gelir (bkz. lib/chat/plan.ts, `CategoryPlan.label`),
   * kullanıcının ilk mesajından değil. Ham mesaj başlık olarak kullanılsaydı
   * "acaba 1500 tl altı bi mouse önerir misin" gibi bir cümle olduğu gibi
   * tepeye yazılırdı; asistanın o cümleden ÇIKARDIĞI ürün ise tam olarak
   * aranan şey.
   *
   * Plan yoksa alan HİÇ GÖNDERİLMEZ ve arayüz başlığı çizmez. Kullanıcı
   * ürünle ilgisiz bir şey yazdığında (`stage` hâlâ `PRODUCT_TYPE`) kategori
   * belirlenmemiş demektir; oraya bir şey yazmak uydurmak olurdu.
   */
  title?: string;
}
