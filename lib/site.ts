/**
 * ---------------------------------------------------------------------------
 * Sitenin kendi adresi
 * ---------------------------------------------------------------------------
 * Üç yer mutlak bir adres kurmak zorunda: paylaşım bağlantısı
 * (app/api/sessions/[id]/share/route.ts), `robots.txt` ve `sitemap.xml`. Üçü de
 * `process.env.NEXT_PUBLIC_SITE_URL`'i kendi başına okusaydı, sondaki eğik
 * çizginin kırpılması ya da Vercel yedeğine düşülmesi gibi kararlar üç ayrı
 * yerde yaşar ve zamanla ayrışırdı.
 *
 * ---------------------------------------------------------------------------
 * SIRALAMA
 * ---------------------------------------------------------------------------
 *   1. NEXT_PUBLIC_SITE_URL  — açık niyet; her şeyin üstünde.
 *   2. VERCEL_PROJECT_PRODUCTION_URL — platformun bildirdiği ÜRETİM alan adı.
 *      `VERCEL_URL` BİLEREK kullanılmıyor: o, her dağıtıma özel rastgele bir
 *      adres verir (`biomatch-a1b2c3.vercel.app`). Paylaşım bağlantısına o
 *      adres yazılsaydı bağlantı, bir sonraki dağıtımdan sonra da o ESKİ
 *      dağıtımı açardı — yani sohbetin donmuş bir kopyasını.
 *   3. http://localhost:3000 — yalnızca yerel geliştirme.
 *
 * Değişken tanımlanmadığında SESSİZCE yanlış bir adres üretmek yerine 2. ve 3.
 * adımlar var; ama ikisi de tahmin. Üretimde `NEXT_PUBLIC_SITE_URL` tanımlanmalı
 * (bkz. .env.example).
 * ---------------------------------------------------------------------------
 */

/** Sondaki eğik çizgi kırpılır: birleştirme yapan taraf onu kendisi koyuyor. */
function normalize(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/**
 * Açıkça yapılandırılmış adres; yoksa null.
 *
 * Ayrı bir fonksiyon, çünkü istek bağlamı olan çağıran (paylaşım rotası)
 * yapılandırma yoksa TAHMİNE değil isteğin kendi origin'ine düşmeli — orası
 * platform değişkeninden daha doğru bir cevap.
 */
export function configuredSiteUrl(): string | null {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return normalize(explicit);

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return normalize(`https://${vercel}`);

  return null;
}

/**
 * Mutlak taban adres. İstek bağlamı OLMAYAN çağıranlar için (robots, sitemap).
 *
 * Bu iki dosya derleme sırasında da çalışabiliyor; o anda ortada bir istek yok,
 * dolayısıyla origin'e düşmek mümkün değil.
 */
export function siteUrl(): string {
  return configuredSiteUrl() ?? "http://localhost:3000";
}

/**
 * İstek bağlamındaki mutlak taban adres.
 *
 * Yapılandırma varsa O kazanır: vekil arkasında isteğin origin'i iç adresi
 * (`http://10.0.0.4:3000`) gösterebiliyor ve o adres, kullanıcıya gönderilen bir
 * bağlantıda hiçbir işe yaramaz.
 */
export function siteOrigin(request: Request): string {
  return configuredSiteUrl() ?? normalize(new URL(request.url).origin);
}
