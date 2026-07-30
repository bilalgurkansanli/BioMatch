import Anthropic from "@anthropic-ai/sdk";

/**
 * ---------------------------------------------------------------------------
 * Model seçimi ve süre bütçesi
 * ---------------------------------------------------------------------------
 * Hangi çağrının hangi modeli ve ne kadar süreyi kullandığı TEK YERDE.
 * Dağıtık hâlde tutulduğunda iki şey oluyordu: bir dosyada model değişip
 * diğerinde unutuluyor, ve toplam süre bütçesinin (bkz. route.ts,
 * `maxDuration`) aşılıp aşılmadığı hiçbir yerden görülemiyor.
 * ---------------------------------------------------------------------------
 */

/**
 * Bütün LLM çağrılarının modeli.
 *
 * Bir kez Sonnet 5'e geçirilmesi denendi ve geri alındı (2026-07-30, karar
 * kullanıcının). Buradan değiştirilecekse İKİ ŞEY birlikte değişmeli:
 *
 *   1. `thinking` ve `output_config.effort` — Haiku 4.5 ikisini de KABUL
 *      ETMEZ ve istek 400 ile reddedilir. Sonnet/Opus tarafında ise
 *      `thinking` varsayılan olarak AÇIK gelir ve `max_tokens` düşünme ile
 *      yanıtın TOPLAMINI sınırladığı için şema yarıda kesilebilir; kapatmak
 *      açıkça söylenmeli.
 *   2. Aşağıdaki süre sınırları — ölçüldü: aynı çağrı Sonnet 5'te tur başına
 *      ~1-2 sn daha uzun sürüyor ve bu, tavsiye turunda scraping bütçesinin
 *      üstüne biniyor.
 */
export const CHAT_MODEL = "claude-haiku-4-5";

/**
 * ---------------------------------------------------------------------------
 * YEDEK SAĞLAYICI — Gemini
 * ---------------------------------------------------------------------------
 * Trafik büyüyüp Claude maliyeti ağırlaşırsa ortama `GEMINI_API_KEY` yazılması
 * yeterli: sistem olduğu gibi Gemini üzerinden yürür (bkz. lib/chat/provider.ts).
 *
 * Model adı ORTAM DEĞİŞKENİYLE ezilebilir ve bu bilinçli. Sağlayıcıların model
 * adları sık değişiyor; koda gömülü tek bir ad, aylar sonra anahtarı girip
 * "çalışmıyor" diyen biri için teşhis edilmesi zor bir 404 demek olurdu.
 * Değiştirmek için kod dağıtmak gerekmiyor.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

/** API kökü. Ayrı sabit: kurumsal/vekilli kurulumlar bunu değiştiriyor. */
export const GEMINI_ENDPOINT =
  process.env.GEMINI_ENDPOINT?.trim() ||
  "https://generativelanguage.googleapis.com/v1beta";

/**
 * ---------------------------------------------------------------------------
 * Süre sınırları
 * ---------------------------------------------------------------------------
 * SDK'nın varsayılan süre sınırı 10 DAKİKA. Bu, 30-45 saniyelik bir sunucusuz
 * fonksiyonda hiçbir şey ifade etmiyor: model takılırsa istek fonksiyonla
 * birlikte ölüyor ve kullanıcı yanıt yerine 504 görüyor.
 *
 * Sınırı kendimiz koyunca aynı durum YEDEK YOLA düşüyor — ve her çağrının
 * zaten bir yedeği var:
 *   understand -> kural tabanlı çözümleyici
 *   plan       -> sade plan (yalnızca kategori adıyla arama)
 *   answer     -> "açıklayamadım" + bekleyen soru tekrar sorulur
 *   select     -> skor sırası
 *
 * Yani sınır aşıldığında sohbet körelir ama ÇALIŞIR. Alternatifi, hiç yanıt
 * gelmemesi.
 *
 * Sayılar Haiku 4.5'in ölçülen süresine göre BOL tutuldu (tipik çağrı 1-3 sn).
 * Amaç yavaş çağrıyı kesmek değil, TAKILAN çağrıyı kesmek.
 */

/**
 * Anlama. Her mesajda çalışıyor ve tavsiye turunda scraping'in ÖNÜNDE;
 * bu yüzden en dar sınır burada.
 */
export const NLU_TIMEOUT_MS = 10_000;

/** Plan üretimi. Kategori başına bir kez çalışır ve sonucu kalıcılaşır. */
export const PLAN_TIMEOUT_MS = 15_000;

/** Soru yanıtlama. Turda scraping yok, bütçe rahat. */
export const ANSWER_TIMEOUT_MS = 15_000;

/** Seçim. Scraping'den ARTAN süreyi kullanıyor; sınır bilerek dar. */
export const SELECT_TIMEOUT_MS = 8_000;

/**
 * İstemciyi verilen süre sınırıyla kurar.
 *
 * @param timeoutMs Tek denemenin üst sınırı (milisaniye).
 * @param maxRetries SDK'nın kendi tekrar denemesi. VARSAYILAN 0 —
 *   SDK'nın varsayılanı 2 ve bu, en kötü durumda süreyi ÜÇE katlıyor
 *   (sınır × deneme sayısı). Yeniden denemeye değecek yer varsa (plan,
 *   yanıt) çağıran taraf açıkça 1 veriyor.
 *
 * Anahtarın varlığını çağıran taraf kontrol ediyor; SDK anahtar yokken
 * kurulum anında hata atar.
 */
export function anthropicClient(timeoutMs: number, maxRetries = 0): Anthropic {
  return new Anthropic({ timeout: timeoutMs, maxRetries });
}
