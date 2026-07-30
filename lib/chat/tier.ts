/**
 * ---------------------------------------------------------------------------
 * Kullanım katmanları
 * ---------------------------------------------------------------------------
 * Kullanıcı üç katmandan birinde olur ve katman İKİ sınırı birden belirler:
 * ürün araması hakkı ve tek mesajın uzunluğu.
 *
 *   misafir  — giriş yok. TEK bir arama, günlük değil TOPLAM.
 *   üye      — Google ile giriş. Günde üç arama, geçmiş saklanır.
 *   yönetici — `ADMIN_EMAILS` listesindeki hesap. Sınırsız arama.
 *
 * Bu dosya BİLEREK saf: hem API rotası hem tarayıcıdaki `ChatContainer`
 * buradan okuyor. Sınırların iki yerde ayrı ayrı yazılması, birini
 * güncelleyip diğerini unutmanın en kolay yoluydu.
 *
 * Katmanı SUNUCU belirler (bkz. app/api/chat/route.ts): oturum çerezi
 * doğrulanır. Arayüzün elindeki değer yalnızca gösterim içindir — istemcinin
 * "ben üyeyim" demesi sınırı yükseltmez.
 * ---------------------------------------------------------------------------
 */

export type UserTier = "guest" | "member" | "admin";

export interface TierLimits {
  /** Ürün araması hakkı — `window` hangi süreye ait olduğunu söyler. */
  searches: number;
  /**
   * MESAJ hakkı — arama hakkından ayrı ve ondan çok daha yüksek.
   *
   * Neden ikinci bir sayaç gerekti: kota arama başına harcanıyor ve bu doğru
   * (bir arama 4-5 turluk soru-cevap demek). Ama ölçüldü ki (2026-07-30) araya
   * hiç yeni arama girmediği sürece kullanıcı SINIRSIZ mesaj yazabiliyordu:
   * planı kurulmuş, henüz ürün görmemiş bir misafir "DPI ne demek" sorusunu
   * arka arkaya sordu, dördüne de cevap geldi ve sayaç hiç kıpırdamadı. Her tur
   * iki LLM çağrısı demek — yani arama kotası dolduktan sonra bile maliyet
   * üretmenin açık kapısı.
   *
   * Bu sayaç o kapıyı kapatıyor. Sınır BOL: amaç kullanıcıyı kısıtlamak değil,
   * kötüye kullanımın ÜST SINIRINI koymak. Normal bir sohbet buraya değmez.
   */
  messages: number;
  /**
   * Hakkın penceresi.
   *
   *   "lifetime" — sayaç hiç sıfırlanmaz. Misafir için bu kasıtlı bir seçim:
   *                bir kez baksın, devamı için giriş yapsın.
   *   "daily"    — her gün (UTC) sıfırlanır.
   */
  window: "lifetime" | "daily";
  /** Tek mesajın azami karakter sayısı. */
  maxMessageChars: number;
}

/**
 * Karakter sınırı neden katmana bağlı?
 *
 * İki işi birden görüyor:
 *
 *   1. MALİYET — her karakter bir LLM girdisi. Sınır, hakkı bitmiş bir
 *      kullanıcının son mesajıyla dahi bize çıkarabileceği tavanı belirliyor.
 *   2. KÖTÜYE KULLANIM — uzun metin, asistana talimat enjekte etmeye
 *      çalışmanın olağan taşıyıcısı. Sınır bunu imkânsız kılmaz (kısa bir
 *      talimat da yazılabilir) ama işi zorlaştırır ve maliyetini sabitler.
 *
 * Asıl enjeksiyon savunması burada DEĞİL: modelin çıktısı şemaya zorlanıyor
 * (bkz. lib/chat/understand.ts, plan.ts, select.ts), dışarıdan gelen ürün
 * başlıkları VERİ olarak sınırlandırılıyor (bkz. lib/chat/select.ts) ve
 * asistanın çağırabileceği yan etkili bir araç yok. Karakter sınırı bunların
 * yerine geçmez, üstüne eklenir.
 *
 * 200 karakter gerçek bir talebi kesmiyor: "Oğluma 8 yaşında, numaralı,
 * havuzda kullanacağı deniz gözlüğü arıyorum, bütçem 500 lira" 100 karakter.
 */
export const TIER_LIMITS: Record<UserTier, TierLimits> = {
  /**
   * Misafirin hakkı ÖMÜRLÜK, günlük değil: bir kez bakar, devamı için giriş
   * yapar.
   *
   * Bunun bilinen bedeli, kabul edilerek seçildi: misafirin tek kimliği IP
   * özeti, dolayısıyla aynı IP'yi paylaşan kişiler tek misafir sayılır. Türkiye
   * mobil operatörlerinde CGNAT yaygın; aynı çıkış IP'sinin arkasında yüzlerce
   * kişi olabiliyor. Yani bir okuldan/ofisten/mobil ağdan ilk gelen hakkı
   * kullanınca sonrakiler doğrudan giriş ekranına çarpar.
   *
   * Alternatifler daha kötüydü: tarayıcı işareti gizli sekmede sıfırlanır (yani
   * hiç koruma değil), giriş zorunluluğu ise ürüne bakmak isteyen herkesi
   * kapıda kaybettirirdi.
   */
  /**
   * Misafirin mesaj hakkı da ÖMÜRLÜK — arama hakkıyla aynı pencere.
   *
   * 25 sayısı bir sohbetin gerçek uzunluğundan çıktı: tek bir arama, plan
   * soruları (en fazla 4) + bütçe + birkaç bilgi sorusu + "başkalarını göster"
   * turlarıyla en kötü ihtimalle 12-15 mesaj sürüyor. 25 bunun rahat iki katı,
   * yani dürüst kullanıcı bu duvarı GÖRMEZ.
   *
   * Ömürlük olmasının bilinen bedeli arama hakkındakiyle aynı ve aynı gerekçeyle
   * kabul edildi: paylaşılan bir IP'nin (CGNAT) arkasındaki herkes tek sayacı
   * paylaşır. Günlük yapmak bu bedeli kaldırırdı ama misafire her gün yenilenen
   * bir maliyet bütçesi vermek olurdu — oysa misafirin arama hakkı zaten
   * yenilenmiyor.
   */
  guest: { searches: 1, messages: 25, window: "lifetime", maxMessageChars: 200 },

  /**
   * Üyenin günlük 3 aramasına karşılık 80 mesaj.
   *
   * Oran bilinçli olarak geniş: üç aramanın soru-cevabı ~45 mesaj eder, geri
   * kalanı da fikir sorma ve liste iyileştirme payı. Sayı, günde 80 turdan
   * fazlasını yalnızca otomatik bir istemcinin üretebileceği varsayımına
   * dayanıyor.
   */
  member: { searches: 3, messages: 80, window: "daily", maxMessageChars: 500 },

  /**
   * Yönetici — projeyi işleten hesap.
   *
   * `searches: Infinity` bir işaret değil, doğrudan çalışan bir değer:
   * `isExhausted` "kullanılan >= sınır" karşılaştırmasını yapıyor ve bu hiçbir
   * zaman doğru olmuyor. Sayaç da hiç yazılmıyor (bkz. lib/chat/quota.ts) —
   * sonu gelmeyen bir sayacı saymak boş bir veritabanı turu demek.
   *
   * `window` yine de "daily": sınırsız bir hakkın penceresi anlamsız ama alanın
   * boş kalması `readQuota`'nın hangi tabloya bakacağını belirsiz bırakırdı.
   */
  admin: {
    searches: Number.POSITIVE_INFINITY,
    messages: Number.POSITIVE_INFINITY,
    window: "daily",
    maxMessageChars: 2000,
  },
};

/**
 * Mesaj sayacı için `TierLimits` görünümü.
 *
 * `consumeQuota` sınırı `searches` alanından okuyor; ona mesaj sınırını o alanda
 * vermek gerekiyor. Sayacın arama hakkıyla karışmamasını sağlayan şey alan adı
 * değil, AD ALANI: kimlik `scope: "message"` ile üretiliyor (bkz.
 * lib/chat/quota.ts, `quotaIdentity`) ve tamamen ayrı bir satıra yazıyor.
 *
 * Ayrı bir `consumeMessageQuota` yazmak yerine bu dönüşümün seçilme sebebi:
 * sayacın atomikliği (`ON CONFLICT DO UPDATE`), pencere seçimi ve açık
 * başarısızlık davranışı tek yerde kalsın. İkinci bir uygulama, ikinci bir
 * yarış koşulu ihtimali demekti.
 */
export function messageLimitsFor(tier: UserTier): TierLimits {
  const limits = TIER_LIMITS[tier];

  return {
    searches: limits.messages,
    messages: limits.messages,
    window: limits.window,
    maxMessageChars: limits.maxMessageChars,
  };
}

/**
 * Kimlik sorusu muafiyeti — "BioMatch nedir?" için tek seferlik hak.
 *
 * Arama hakkı bitmiş kullanıcı bu soruyu BİR KEZ sorabiliyor (bkz.
 * app/api/chat/route.ts — erken kapı). Ayrı bir `TierLimits` olmasının sebebi,
 * `consumeQuota`nın hazır ve atomik sayacını yeniden kullanabilmek; sayaç ayrı
 * bir ad alanında tutuluyor, arama hakkına dokunmuyor.
 *
 * `window: "lifetime"` kasıtlı: günlük olsaydı muafiyet her gün tazelenir ve
 * "bir kereliğine" sözü tutulmazdı.
 *
 * `maxMessageChars` bu sayaçta kullanılmıyor; alan arayüz için değil tip için
 * dolduruldu ve katmanın kendi sınırı zaten daha önce uygulanıyor.
 */
export const ABOUT_GRANT: TierLimits = {
  searches: 1,
  /** Bu sayaç mesaj saymıyor; alan tip için dolduruldu. */
  messages: 0,
  window: "lifetime",
  maxMessageChars: 0,
};

/**
 * Yönetici hesapların listesi — `ADMIN_EMAILS`, virgülle ayrılmış.
 *
 * NEDEN BU SEFER ORTAM DEĞİŞKENİ SERBEST:
 * Yukarıdaki sınırların ortam değişkeniyle ezilmesi yasak, çünkü yanlışlıkla
 * üretime taşınan bir sayı HERKESİN sınırını sessizce yükseltirdi. Buradaki
 * risk aynı değil: bu bir SAYI değil, bir KİMLİK listesi. Yanlış taşınan bir
 * değerin sonucu "adı yazılı olan tek hesap sınırsız çalışır" olur, "kota
 * kalkar" değil.
 *
 * Kod yerine ortam değişkeni olmasının sebebi ise gizlilik: kişisel e-posta
 * adresi depoya girmemeli.
 *
 * Liste boşsa hiç kimse yönetici değildir — açık başarısızlık yok, sessiz bir
 * yetki de yok.
 */
function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

/**
 * Katmanı belirler.
 *
 * @param emailVerified E-postanın SAĞLAYICI tarafından doğrulanmış olması şart.
 *
 * Bu parametre olmasaydı yönetici yetkisi "doğru adresi yazabilen herkese"
 * açık olurdu: Supabase projesinde e-posta/parola kaydı açıksa biri
 * `ADMIN_EMAILS` içindeki adresle kaydolup, adresin sahibi olduğunu hiç
 * kanıtlamadan sınırsız hak alırdı. Google ile girişte alan zaten dolu geliyor,
 * yani gerçek kullanıcı için bir sürtünme yaratmıyor.
 */
export function resolveTier(input: {
  isSignedIn: boolean;
  email?: string | null;
  emailVerified?: boolean;
}): UserTier {
  if (!input.isSignedIn) return "guest";
  if (input.emailVerified && isAdminEmail(input.email)) return "admin";

  return "member";
}

export function limitsFor(tier: UserTier): TierLimits {
  return TIER_LIMITS[tier];
}
