/**
 * ---------------------------------------------------------------------------
 * Veri saklama politikası — SABİTLER
 * ---------------------------------------------------------------------------
 * Bu dosya bilinçli olarak BAĞIMLILIKSIZ. Saklama süresi hem sunucuda (silme
 * işi) hem tarayıcıda (kullanıcıya gösterilen uyarı) gerekiyor; ikisinin aynı
 * sayıyı kullanması şart.
 *
 * Silme mantığı ayrı dosyada (`purge.ts`) çünkü o Prisma'ya bağlı. Aynı
 * dosyada olsalardı Client Component olan kenar çubuğu sabiti alırken `pg`
 * sürücüsünü de tarayıcı paketine çekerdi — derleme "Can't resolve 'dns'" ile
 * kırılıyordu.
 * ---------------------------------------------------------------------------
 */

/**
 * Sohbetlerin saklanma süresi (gün).
 *
 * Ölçüt SON HAREKET (`updatedAt`), açılış tarihi değil: kullanıcı iki ay önce
 * başlattığı sohbete dün devam ettiyse o sohbet yaşıyordur.
 */
export const CHAT_RETENTION_DAYS = 30;
