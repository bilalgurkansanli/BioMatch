/**
 * ---------------------------------------------------------------------------
 * LLM hatalarını loga yazılabilir hâle getirme
 * ---------------------------------------------------------------------------
 * Ham hata nesnesi ASLA loglanmaz: bazı HTTP istemcileri hata nesnesine isteğin
 * kendisini (başlıklar dahil) iliştirir. Sunucunun model anahtarı (hangi
 * sağlayıcı olursa olsun) bu yolla log dosyasına düşebilir — açık kaynak bir
 * projede bu, kurulumu yapan herkesin sorunu olurdu. Dışarı yalnızca durum kodu
 * ve maskelenmiş mesaj çıkar.
 * ---------------------------------------------------------------------------
 */

/**
 * Sistem promptunu ÖNBELLEKLENEBİLİR bir bloğa sarar.
 *
 * Neden: sistem promptlarımız her çağrıda birebir aynı ve büyük — `understand`
 * için kimlik + talimat + şema açıklamaları ~3.000 jeton. Her mesajda tam
 * fiyattan gönderiliyordu. `cache_control` ile ilk çağrı önbelleğe yazar,
 * sonraki çağrılar okuma fiyatından (girdinin ~onda biri) geçer.
 *
 * İsabet oranı yüksek çünkü bir sohbetin turları dakikalar içinde geçiyor ve
 * önbellek penceresi bunu rahat kapsıyor. Kaçırılsa bile maliyet eski hâline
 * döner; bozan bir tarafı yok.
 *
 * Küçük promptlar (`answer`) sarılmıyor: önbellekleme için bir alt jeton eşiği
 * var ve eşiğin altındaki blokta yazma maliyeti kazancı yer.
 */
export function cachedSystem(text: string) {
  return [
    {
      type: "text" as const,
      text,
      cache_control: { type: "ephemeral" as const },
    },
  ];
}

/** HTTP durum kodu taşıyan hata nesnesi (Anthropic SDK `APIError`). */
function statusOf(cause: unknown): number | null {
  if (!cause || typeof cause !== "object") return null;

  const status = (cause as { status?: unknown }).status;
  return typeof status === "number" ? status : null;
}

export function describeApiError(cause: unknown): string {
  const status = statusOf(cause);
  const message = cause instanceof Error ? cause.message : "bilinmeyen hata";

  const safe = redactKeys(message);
  return status ? `HTTP ${status}: ${safe}` : safe;
}

/**
 * Metinde anahtara benzeyen ne varsa maskeler.
 *
 * Son savunma hattı: hata mesajının içinde anahtar geçmemesi gerekir ama bunu
 * sağlayan taraf biz değiliz. Ucuz bir güvence.
 *
 * İKİ SAĞLAYICI, İKİ KALIP. Gemini anahtarları `AIza` ile başlıyor ve Google'ın
 * hata gövdeleri isteği yansıtabiliyor. Yalnızca Anthropic kalıbı maskelenmiş
 * olsaydı, sağlayıcı değiştiği gün bu dosyanın verdiği güvence sessizce ortadan
 * kalkardı — ve bunu kimse fark etmezdi, çünkü kod hâlâ "maskeliyor" gibi
 * görünürdü.
 */
export function redactKeys(text: string): string {
  return text
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-***")
    .replace(/AIza[A-Za-z0-9_-]{10,}/g, "AIza***");
}
