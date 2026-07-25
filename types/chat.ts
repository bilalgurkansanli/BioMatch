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
export type Marketplace = "TRENDYOL" | "HEPSIBURADA" | "AMAZON_TR";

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

  /** Aday ürün kümesi içinde normalize edilmiş F/P skoru (0–1). */
  fpScore: number;
  /** Sıralamadaki yeri: 1, 2 veya 3. */
  rank: number;

  /** Asistanın bu ürünü neden seçtiğine dair kısa gerekçe. */
  reason?: string;
  /** Kategoriye özel teknik özellikler; kartta rozet olarak gösterilir. */
  specs?: Record<string, string | number>;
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

  /** Yalnızca tavsiye mesajlarında dolu olur (en fazla 3 ürün). */
  recommendations?: RecommendedProduct[];
  /** Kullanıcıya tek tıkla cevap verdiren hazır seçenekler. */
  quickReplies?: string[];
}

/** `POST /api/chat` istek gövdesi. */
export interface ChatRequestBody {
  /** İlk mesajda null; sunucu yeni oturum açıp kimliğini geri döndürür. */
  sessionId: string | null;
  message: string;
}

/** `POST /api/chat` başarılı yanıt gövdesi. */
export interface ChatResponseBody {
  sessionId: string;
  /** Durum makinesinin bu turdan sonraki aşaması. */
  stage: ConversationStage;
  /** Asistanın ürettiği yanıt. */
  message: ChatMessage;
}
