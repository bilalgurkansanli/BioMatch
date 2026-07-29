/**
 * ---------------------------------------------------------------------------
 * Çerez onayı — paylaşılan sözleşme
 * ---------------------------------------------------------------------------
 * İki kategori var ve ayrımı yapan soru şu: kullanıcı bunu reddederse site
 * çalışır mı?
 *
 *   ZORUNLU  — oturum çerezi (Supabase Auth), misafir tercihi, kota kimliği.
 *              Reddedilemez, çünkü reddi "giriş yapamayacaksın" demek olurdu.
 *              Onay da istenmez: KVKK ve GDPR bu kategoriyi açık rızadan muaf
 *              tutuyor (hizmetin verilmesi için zorunlu).
 *   ANALİTİK  — Microsoft Clarity. Tamamen isteğe bağlı; reddedilirse betik
 *              SAYFAYA HİÇ YÜKLENMEZ.
 *
 * Kritik nokta: "reddet" seçeneği betiği yükleyip devre dışı bırakmaz, hiç
 * yüklemez. Yüklenip sonra susturulan bir izleyici, izin verilmemiş bir üçüncü
 * tarafa yine de IP adresi ve `User-Agent` sızdırır — reddin karşılığı bu
 * olamaz.
 *
 * Karar `localStorage`'da tutulur, çerezde değil. Sebep: karar sunucuya hiç
 * gitmiyor (analitik tamamen tarayıcı tarafında yükleniyor), dolayısıyla her
 * istekte taşınmasının bir faydası yok — çereze yazmak, çerez sormanın kaydını
 * gereksiz bir çerezde tutmak olurdu.
 * ---------------------------------------------------------------------------
 */

export type ConsentChoice = "accepted" | "rejected";

/** Karar verilmediyse `null`. */
export type ConsentState = ConsentChoice | null;

export const CONSENT_STORAGE_KEY = "biomatch.cookie-consent";

/**
 * Clarity proje kimliği. Tanımlı değilse analitik YOKTUR ve çerez bandı da
 * gösterilmez — sorulacak bir şey kalmadığı için.
 *
 * `NEXT_PUBLIC_*` derleme anında gömülür; bu kontrol tarayıcıda da çalışır.
 */
export const CLARITY_PROJECT_ID =
  process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim() || null;

export const IS_ANALYTICS_CONFIGURED = CLARITY_PROJECT_ID !== null;
