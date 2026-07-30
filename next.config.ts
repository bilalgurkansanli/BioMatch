import type { NextConfig } from "next";

/**
 * `/embed` sayfasını iframe içine alabilecek origin listesi.
 *
 * Varsayılan KAPALI: yalnızca kendi origin'imiz çerçeveleyebilir. Harici
 * gömme, `EMBED_ALLOWED_ORIGINS` açıkça tanımlanana kadar çalışmaz — bir
 * gömme özelliğinin sessizce "herkese açık" gelmesi, kimsenin fark etmediği
 * bir tıklama hırsızlığı yüzeyi bırakırdı.
 */
function frameAncestors(): string {
  const configured = (process.env.EMBED_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    // Yıldız tüm listeyi anlamsızlaştırır; bilerek kabul edilmiyor.
    .filter((origin) => origin.length > 0 && origin !== "*");

  return ["'self'", ...configured].join(" ");
}

/**
 * Geliştirme sunucusuna BAŞKA BİR ADRESTEN erişebilecek origin'ler.
 *
 * `next dev` varsayılan olarak yalnızca kendisinin bağlandığı adresten
 * (localhost) gelen istekleri kabul eder; başka bir origin'den gelen
 * GELİŞTİRME İSTEKLERİNİ (HMR bağlantısı, `_next` altındaki dev paketleri)
 * engeller. Amaç, geliştirme sunucusuna yerel ağdan izinsiz erişimi kesmek.
 *
 * Bunun tüneller üzerindeki etkisi kafa karıştırıcı: sayfanın KENDİSİ açılıyor
 * — sunucu HTML'i geliyor, ekran çiziliyor, her şey yolunda görünüyor. Ama
 * istemci paketleri engellendiği için React hidrasyonu hiç tamamlanmıyor ve
 * sayfa CANSIZ kalıyor: hiçbir düğme, hiçbir giriş alanı çalışmıyor. Aynı
 * uygulama `localhost:3000` üzerinde sorunsuz çalıştığı için hata da uygulamada
 * aranıyor.
 *
 * `*.trycloudflare.com` Cloudflare'in hızlı tünellerinin (`cloudflared tunnel
 * --url ...`) verdiği rastgele alt alan adları. Kendi alan adınızla bir tünel
 * ya da ngrok gibi başka bir araç kullanıyorsanız kodu değiştirmeden
 * `DEV_ALLOWED_ORIGINS` ile ekleyin (virgülle ayrılmış).
 *
 * YALNIZCA GELİŞTİRMEDE geçerli: üretim derlemesinde bu ayarın hiçbir etkisi
 * yok, dolayısıyla bir güvenlik gevşetmesi taşımıyor.
 */
function devOrigins(): string[] {
  const extra = (process.env.DEV_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return ["*.trycloudflare.com", ...extra];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins(),

  /**
   * Çerçeveleme politikası.
   *
   * Site genelinde çerçeveleme KAPALI, yalnızca `/embed` açık. Bu ayrım
   * olmasaydı gömme özelliğini eklemek tüm sayfaları çerçevelenebilir
   * yapardı.
   */
  async headers() {
    return [
      {
        /**
         * `/embed` dışındaki her yol.
         *
         * `embed$` — sondaki çapa şart: `embed` yazıp bırakmak, ileride
         * eklenecek `/embedded-...` gibi yolları da sessizce korumasız
         * bırakırdı.
         */
        source: "/:path((?!embed$).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        source: "/embed",
        headers: [
          /**
           * `X-Frame-Options` BİLEREK verilmiyor: o başlık origin listesi
           * desteklemez (yalnızca DENY / SAMEORIGIN) ve verilirse modern
           * tarayıcıların bir kısmında `frame-ancestors`'ı ezerek gömmeyi
           * tamamen engeller.
           */
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors ${frameAncestors()}`,
          },
        ],
      },
    ];
  },

  images: {
    /**
     * Ürün görselleri pazaryerlerinin kendi CDN'lerinden gelir. `next/image`
     * güvenlik gereği yalnızca burada beyaz listeye alınan host'lardan görsel
     * yükler; listede olmayan bir host çalışma zamanında hata verir.
     *
     * Yeni bir pazaryeri eklenirse (bkz. `Marketplace` enum'ı) host'unu da
     * buraya eklemek gerekir.
     */
    remotePatterns: [
      // Trendyol
      { protocol: "https", hostname: "cdn.dsmcdn.com" },
      // Hepsiburada
      { protocol: "https", hostname: "productimages.hepsiburada.net" },
      // Amazon TR
      { protocol: "https", hostname: "m.media-amazon.com" },
      { protocol: "https", hostname: "images-na.ssl-images-amazon.com" },
      // MediaMarkt
      { protocol: "https", hostname: "assets.mmsrg.com" },
      /**
       * Akakçe iki host kullanıyor: kendi yüklediği görseller `cdn.akakce.com`,
       * mağazalardan gelenler ise `iis-akakce.akamaized.net` üzerinden VEKİL
       * edilir (kaynak adres sorgu dizesine gömülüdür). İkincisi bu yüzden
       * n11, PttAVM, İdefix gibi hiç tanımadığımız mağazaların görsellerini de
       * karşılar — tek tek host eklemeye gerek kalmaz.
       */
      { protocol: "https", hostname: "cdn.akakce.com" },
      { protocol: "https", hostname: "iis-akakce.akamaized.net" },
    ],

    /**
     * Mock katalog, public/products/ altındaki yerel SVG yer tutucuları kullanır.
     * `next/image` güvenlik gereği SVG'yi varsayılan olarak reddeder; burada
     * açarken Next.js'in önerdiği sıkı CSP'yi de birlikte uyguluyoruz:
     * görsel içindeki script çalıştırılamaz, kaynak yükleyemez.
     *
     * Gerçek ürün görselleri devreye girdiğinde bu iki satır kaldırılabilir.
     */
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
};

export default nextConfig;
