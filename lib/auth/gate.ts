import { POLICY_VERSION } from "@/lib/legal/policy";

/**
 * ---------------------------------------------------------------------------
 * Giriş kapısı — durumun tutulduğu yer
 * ---------------------------------------------------------------------------
 * Kapı iki AYRI olgu taşıyor ve bunların karıştırılmaması bu dosyanın varlık
 * sebebi:
 *
 *   ONAY      — kullanıcı politikaları onayladı. KALICI. Her ziyarette yeniden
 *               sormak, onayı bir tıklama alışkanlığına çevirir; okunmadan
 *               geçilen bir kutu onay değildir. Sürümle birlikte saklanıyor,
 *               yani metin değişince yeniden sorulur.
 *
 *   ZİYARET   — kullanıcı bu ziyarette "misafir olarak devam et" dedi. GEÇİCİ.
 *               Tarayıcı kapanınca biter, çünkü giriş ekranı bir hoş geldin
 *               süsü değil giriş çağrısı: misafir hakkının sınırlı olduğunu
 *               anlatan tek yer orası ve kullanıcının onu tekrar görmesi
 *               gerekiyor (bu karar daha önce de böyleydi, bkz. git geçmişinde
 *               useGuestMode).
 *
 * NEDEN ÇEREZ, `localStorage` DEĞİL: yönlendirmeyi artık sunucu yapıyor
 * (bkz. middleware.ts). `localStorage`'ı sunucu göremez; göremediği için önce
 * sohbeti çizer, sonra giriş ekranı üstüne kapanırdı — kapı olması gereken
 * şeyin sonradan çakılması. Çerezin kendisi zaten "zorunlu" kategoride:
 * hizmetin verilmesi için gerekli, izleme amacı taşımıyor (bkz.
 * lib/analytics/consent.ts).
 *
 * ÇEREZLER `httpOnly` DEĞİL ve bu bilinçli: güvenlik sınırı değiller. Gerçek
 * kapı sunucudaki kota ve oturum doğrulaması (bkz. app/api/chat/route.ts).
 * Bunlar yalnızca "bu ekranı göstermeli miyim" sorusunu cevaplıyor ve giriş
 * ekranının kendisi de okumak zorunda — onay verilmişse kutu işaretli gelsin.
 * ---------------------------------------------------------------------------
 */

export const POLICY_COOKIE = "biomatch.policy";
export const GUEST_COOKIE = "biomatch.guest";

/** Onay bir yıl yaşar; sürüm değişirse süresi dolmadan da geçersizleşir. */
const POLICY_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Çerezdeki değer GEÇERLİ bir onay mı?
 *
 * Yalnızca varlığına bakmak yetmez: eski sürümü taşıyan bir çerez, kullanıcının
 * görmediği bir metni onaylamış saymak olurdu.
 */
export function isPolicyApproved(value: string | undefined | null): boolean {
  return value === POLICY_VERSION;
}

/**
 * Kapıdan geçildi mi?
 *
 * @param signedIn Oturum var mı? Varsa kapı zaten aşılmıştır — giriş yapmak,
 *   misafir olarak devam etmenin yerine geçer.
 */
export function canEnter({
  signedIn,
  policy,
  guest,
}: {
  signedIn: boolean;
  policy: string | undefined | null;
  guest: string | undefined | null;
}): boolean {
  if (!isPolicyApproved(policy)) return false;

  return signedIn || guest === "1";
}

// ---------------------------------------------------------------------------
// İstemci tarafı yazımlar
// ---------------------------------------------------------------------------
// `document` modül düzeyinde DEĞİL, fonksiyon içinde okunuyor: bu dosya
// middleware tarafından da içe aktarılıyor ve orada `document` yok.

/** Onayı kalıcı olarak kaydeder. */
export function rememberPolicyApproval(): void {
  document.cookie =
    `${POLICY_COOKIE}=${POLICY_VERSION}; Path=/; Max-Age=${POLICY_MAX_AGE_SECONDS}; SameSite=Lax`;
}

/**
 * "Bu ziyarette misafir olarak devam ediyorum" işareti.
 *
 * `Max-Age` YOK: tarayıcı kapanınca silinen bir oturum çerezi. Kalıcı olsaydı
 * giriş ekranı bir daha hiç çıkmazdı.
 */
export function rememberGuestVisit(): void {
  document.cookie = `${GUEST_COOKIE}=1; Path=/; SameSite=Lax`;
}

/**
 * Ziyaret işaretini siler — çıkış yapıldığında çağrılır.
 *
 * Çıkan kullanıcının eski "misafir olarak devam et" tercihi artık onun kararı
 * sayılmaz; o tercihi giriş yapmadan ÖNCE vermişti. Silinmezse çıkış,
 * kullanıcıyı giriş ekranına değil doğrudan misafir sohbetine düşürürdü.
 *
 * ONAY SİLİNMEZ: politikaları okuyup onaylamış olmak, hesaptan çıkmakla
 * geçersizleşen bir şey değil.
 */
export function forgetGuestVisit(): void {
  document.cookie = `${GUEST_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
