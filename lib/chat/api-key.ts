/**
 * ---------------------------------------------------------------------------
 * Kullanıcının kendi Anthropic API anahtarı
 * ---------------------------------------------------------------------------
 * Kendi anahtarını getiren kullanıcı sunucunun anahtarını ve kotasını
 * harcamaz; karşılığında daha yüksek istek sınırı alır.
 *
 * Anahtar bir KİMLİK BİLGİSİDİR. Bu dosyadaki kurallar bunun sonucudur:
 *
 *   * İstek GÖVDESİNDE değil BAŞLIKTA taşınır. Gövde doğrulama hatalarında
 *     yankılanabiliyor, ara katmanlarda kaydediliyor ve tarayıcı geliştirici
 *     araçlarında "Payload" sekmesinde kalıcı görünüyor.
 *   * Sunucuda HİÇBİR YERE yazılmaz: veritabanına değil, oturuma değil, loga
 *     değil. Yalnızca o turdaki LLM çağrılarına verilir ve unutulur.
 *   * Hata kayıtlarına ham hata nesnesi değil, süzülmüş bir özet gider
 *     (bkz. `describeApiError`).
 *
 * Anahtar tarayıcıda `localStorage` içinde durur — sunucu onu saklamadığı için
 * kalıcılığın tek yeri orası. Bu, XSS durumunda okunabileceği anlamına gelir;
 * arayüz kullanıcıyı bu konuda uyarır (bkz. components/chat/ApiKeyDialog.tsx).
 * ---------------------------------------------------------------------------
 */

/** Anahtarın taşındığı istek başlığı. */
export const API_KEY_HEADER = "x-anthropic-api-key";

/**
 * Anthropic anahtarlarının biçimi: `sk-ant-` öneki + rastgele gövde.
 *
 * Bu bir doğrulama değil, ELEME. Amacı, kullanıcının yanlışlıkla yapıştırdığı
 * bir metni (parola, başka servisin anahtarı) Anthropic'e göndermeden fark
 * etmek. Anahtarın gerçekten geçerli olup olmadığını yalnızca Anthropic bilir.
 */
const KEY_PATTERN = /^sk-ant-[A-Za-z0-9_-]{16,200}$/;

export function looksLikeApiKey(value: string): boolean {
  return KEY_PATTERN.test(value.trim());
}

/**
 * İstekten kullanıcının anahtarını okur.
 *
 * Biçimi tutmayan değer YOK SAYILIR (hata döndürülmez): kullanıcı bozuk bir
 * şey yapıştırdıysa sohbet sunucunun anahtarıyla çalışmaya devam etmeli,
 * kesilmemeli. Arayüz biçimi zaten girişte kontrol ediyor.
 */
export function readApiKey(request: Request): string | null {
  const raw = request.headers.get(API_KEY_HEADER);
  if (!raw) return null;

  const trimmed = raw.trim();
  return looksLikeApiKey(trimmed) ? trimmed : null;
}

// ---------------------------------------------------------------------------
// Hata sınıflandırma
// ---------------------------------------------------------------------------

/**
 * Kullanıcının anahtarıyla ilgili bir sorun mu var?
 *
 * Bu ayrım kullanıcıya bildirmek için gerekli. Anahtar bozuksa sohbet kural
 * tabanlı yola düşüp çalışmaya devam ediyor — ama kullanıcıya söylemezsek
 * anahtarının çalıştığını sanır ve körelmiş bir asistanla konuşur.
 */
export type ApiKeyFailure = "invalid" | "quota" | null;

/** HTTP durum kodu taşıyan hata nesnesi (Anthropic SDK `APIError`). */
function statusOf(cause: unknown): number | null {
  if (!cause || typeof cause !== "object") return null;

  const status = (cause as { status?: unknown }).status;
  return typeof status === "number" ? status : null;
}

export function classifyApiKeyFailure(cause: unknown): ApiKeyFailure {
  const status = statusOf(cause);

  if (status === 401 || status === 403) return "invalid";
  if (status === 429) return "quota";

  return null;
}

/**
 * Hatayı loga yazılabilir hâle getirir.
 *
 * Ham hata nesnesi loglanmaz: bazı HTTP istemcileri hata nesnesine isteğin
 * kendisini (başlıklar dahil) iliştirir. Kullanıcının anahtarı bu yolla log
 * dosyasına düşebilir — açık kaynak bir projede bu, kurulumu yapan herkesin
 * sorunu olurdu. Yalnızca durum kodu ve mesaj dışarı çıkar.
 */
export function describeApiError(cause: unknown): string {
  const status = statusOf(cause);
  const message =
    cause instanceof Error ? cause.message : "bilinmeyen hata";

  const safe = redactKeys(message);
  return status ? `HTTP ${status}: ${safe}` : safe;
}

/**
 * Metinde anahtara benzeyen ne varsa maskeler.
 *
 * Son savunma hattı: hata mesajının içinde anahtar geçmemesi gerekir ama
 * bunu sağlayan taraf biz değiliz. Ucuz bir güvence.
 */
export function redactKeys(text: string): string {
  return text.replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-***");
}
