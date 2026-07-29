/**
 * ---------------------------------------------------------------------------
 * Kullanım katmanları
 * ---------------------------------------------------------------------------
 * Kullanıcı iki katmandan birinde olur ve katman İKİ sınırı birden belirler:
 * ürün araması hakkı ve tek mesajın uzunluğu.
 *
 *   misafir  — giriş yok. TEK bir arama, günlük değil TOPLAM.
 *   üye      — Google ile giriş. Günde üç arama, geçmiş saklanır.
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

export type UserTier = "guest" | "member";

export interface TierLimits {
  /** Ürün araması hakkı — `window` hangi süreye ait olduğunu söyler. */
  searches: number;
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
  guest: { searches: 1, window: "lifetime", maxMessageChars: 200 },
  member: { searches: 3, window: "daily", maxMessageChars: 500 },
};

export function resolveTier(input: { isSignedIn: boolean }): UserTier {
  return input.isSignedIn ? "member" : "guest";
}

export function limitsFor(tier: UserTier): TierLimits {
  return TIER_LIMITS[tier];
}
