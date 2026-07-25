import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
