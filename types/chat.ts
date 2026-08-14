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

  /** TL cinsinden fiyat — okunduğu an için bkz. `fetchedAt`. */
  price: number;
  /**
   * Fiyatın kaynaktan OKUNDUĞU an (ISO 8601); bilinmiyorsa yok.
   *
   * Kartta "Fiyat 2 saat önce alındı" olarak gösteriliyor. Sebebi tek cümleyle:
   * fiyatlar 6 saate kadar önbellekten geliyor ve kullanıcı bir sayıya bakıp
   * karar veriyor — o sayının ne kadar eski olduğunu bilmeden verdiği karar,
   * bizim ona söylemediğimiz bir varsayıma dayanıyor.
   *
   * Geçmiş sohbetlerde de doğru çalışıyor ve orada daha da değerli: iki gün
   * önceki bir listeyi açan kullanıcı "Fiyat 2 gün önce alındı" görüyor.
   */
  fetchedAt?: string;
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

/**
 * `POST /api/chat` başarılı yanıt gövdesi.
 *
 * Tel üzerinde ARTIK DOĞRUDAN GİTMİYOR: akışın son olayının içinde taşınır
 * (bkz. `ChatStreamEvent`). Şekli değişmedi — akış yalnızca yanıtın ne zaman
 * geldiğini değiştirdi, ne olduğunu değiştirmedi.
 */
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
   * Kullanıcının ARAMA hakkının güncel durumu — arayüz bunu ekranda gösteriyor.
   *
   * Neden yanıtla birlikte geliyor: kullanıcı hakkının bittiğini ancak duvara
   * çarptığında öğreniyordu. Sayı sohbetin içinde görünürse, kaçıncı aramada
   * olduğunu baştan biliyor ve giriş yapma kararını duvara çarpmadan verebiliyor.
   *
   * SINIRSIZ KATMANDA (yönetici) HİÇ GÖNDERİLMİYOR: `limit` orada `Infinity` ve
   * JSON'a `null` olarak geçiyor — anlamsız bir sayıyı ekrana basmaktansa alanı
   * boş bırakmak doğru. Sayaç zaten o katmanda hiç tutulmuyor
   * (bkz. lib/chat/quota.ts).
   *
   * Ölçülemeyen durumda da yok: `DATABASE_URL` olmadan sayaç tutulamıyor ve
   * uydurma bir "3/3" göstermek yanlış bilgi olurdu.
   */
  quota?: {
    used: number;
    limit: number;
    /** Sayacın penceresi: ömürlük (misafir) ya da günlük (üye). */
    window: "lifetime" | "daily";
  };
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
}

/**
 * ---------------------------------------------------------------------------
 * Akış sözleşmesi
 * ---------------------------------------------------------------------------
 * Bir tavsiye turu 20-40 saniye sürebiliyor ve kullanıcı o süre boyunca tek
 * bir "yazıyor" göstergesine bakıyordu. Gösterge aşama metinlerini KENDİ
 * ZAMANLAYICISIYLA değiştiriyordu — yani ekranda gördüğü ilerleme sunucuda
 * olan bitenle ilgisiz, tahmine dayalı bir animasyondu.
 *
 * Artık sunucu turun neresinde olduğunu söylüyor.
 * ---------------------------------------------------------------------------
 */

/**
 * Turun kullanıcıya bildirilen aşaması.
 *
 * ÜÇ TANE ve daha fazlası bilerek yok. Aşama listesi uzadıkça gösterge bir
 * ilerleme bildirimi olmaktan çıkıp okunması gereken bir günlüğe dönüşüyor;
 * kullanıcının bu ekrandan ihtiyacı olan tek şey "çalışıyor ve kabaca nerede".
 *
 * İSİMLER KAYNAKTAN BAĞIMSIZ. Hangi siteyi okuduğumuz, hangi aracı servisi
 * kullandığımız kullanıcının kararına hiçbir şey katmaz; ayrıca bu bilgi
 * arayüze sızarsa altyapı değiştiğinde (kaynak eklenmesi, yedeğe düşülmesi)
 * kullanıcıya gösterilen metin sessizce yalan söylemeye başlar. Aşamalar
 * NE YAPILDIĞINI söylüyor, NEREDE yapıldığını değil.
 *
 *   thinking   — mesaj çözümleniyor / soru yanıtlanıyor
 *   searching  — aday ürün havuzu toplanıyor
 *   comparing  — adaylar karşılaştırılıyor ve sıralanıyor
 */
export type ChatProgressPhase = "thinking" | "searching" | "comparing";

/**
 * Akıştaki tek bir satır (NDJSON — satır başına bir JSON nesnesi).
 *
 * Neden SSE değil: SSE'nin getirdiği şey (olay adları, otomatik yeniden
 * bağlanma, `Last-Event-ID`) burada işe yaramıyor. Tur tek yönlü ve tek
 * seferlik; yarıda kopan bir turu "kaldığı yerden" sürdürmek mümkün değil,
 * çünkü sunucu tarafında saklanan bir kısmi yanıt yok. NDJSON ise `fetch`in
 * gövdesini satır satır okumaktan fazlasını gerektirmiyor.
 *
 * SIRALAMA GARANTİSİ: sıfır veya daha fazla `progress`, ardından TEK bir
 * `done` ya da `error`. Terminal olay gelmeden akış kapanırsa istemci bunu
 * kesinti sayar (bkz. components/chat/ChatContainer.tsx).
 */
export type ChatStreamEvent =
  | { type: "progress"; phase: ChatProgressPhase }
  /** Turun sonucu; akış öncesi doğrudan dönen gövdenin AYNISI. */
  | { type: "done"; body: ChatResponseBody }
  /**
   * Tur tamamlanamadı.
   *
   * HTTP durumu yine 200 ve bu kaçınılmaz: durum satırı gövdenin ilk
   * baytından önce yazılıyor, hata ise ilk bayttan sonra ortaya çıkıyor.
   * Bedeli, hatanın durum kodu yerine olay tipinden okunması; karşılığında
   * kullanıcı ilk saniyede yanıt akmaya başladığını görüyor.
   */
  | { type: "error"; error: string };
