import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/**
 * ---------------------------------------------------------------------------
 * /robots.txt
 * ---------------------------------------------------------------------------
 * Sayfaların `robots` META etiketi ZATEN var (bkz. app/s/[token]/page.tsx,
 * app/embed/page.tsx, app/demo/*): paylaşılan sohbetler ve vitrin sayfaları
 * dizine girmiyor. Bu dosya onun yerine geçmiyor, ÖNÜNE geçiyor — aradaki fark
 * şu: meta etiketi ancak sayfa ÇEKİLDİKTEN sonra okunabiliyor, yani tarayıcı
 * paylaşılan her sohbeti önce indiriyor. `Disallow` ise isteğin kendisini
 * durduruyor.
 *
 * İkisi birlikte duruyor çünkü ikisi de tek başına eksik: `robots.txt` yalnızca
 * kurallara uyan tarayıcıyı bağlıyor, meta etiketi ise doğrudan bağlantı verilen
 * bir sayfayı dizinden uzak tutuyor.
 *
 * ---------------------------------------------------------------------------
 * DİZİNE AÇIK TEK ADRES: ANA SAYFA
 * ---------------------------------------------------------------------------
 * Liste DIŞLAMAYLA kuruldu ve gerekçesi middleware'deki kapının tersi: orada
 * "yeni rota sessizce korumasız kalmasın" diye kapsama seçilmişti, burada ise
 * yanlış tarafa hata yapmak dizine girmemesi gereken bir şeyin girmesi olur.
 * Bu yüzden kök `Allow: /` değil; kapatılan yollar tek tek yazılı ve dizine
 * girmesi istenen tek adres zaten ana sayfa.
 *
 *   /api/    — sayfa değil.
 *   /auth/   — giriş dönüşü; jetonlu adresler.
 *   /c/      — kullanıcının kendi sohbetleri. Yetkisiz gelen zaten boş görür
 *              ama tarayıcının o adresleri hiç denememesi daha doğru.
 *   /s/      — paylaşılan sohbetler. "Bir kişiye gönderdim" demek,
 *              "internete yayınladım" demek değil (bkz. lib/legal/policy.ts —
 *              politika metni bunu kullanıcıya taahhüt ediyor).
 *   /embed   — gömülü sürüm; ana sayfayla aynı içerik, dizinde yarışmasın.
 *   /login   — kapının kendisi; arama sonucunda görünmesinin bir anlamı yok.
 *   /demo/, /embed-demo.html — üretimde zaten 404 (bkz. middleware.ts).
 *              Yine de yazılı: eski dağıtımlardan kalmış bir bağlantı
 *              üzerinden gelen tarayıcı, 404'ü öğrenmek için bile istek
 *              yapmasın.
 * ---------------------------------------------------------------------------
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/auth/",
        /**
         * `/sohbet` ve `/c/` — uygulamanın kendisi. İkisi de giriş kapısının
         * arkasında, yani tarayıcının göreceği tek şey bir yönlendirme. Dizine
         * girmelerinin bir karşılığı yok; ana sayfa artık ürünü anlatan
         * içeriği taşıyor (bkz. app/page.tsx).
         */
        "/sohbet",
        "/c/",
        "/s/",
        "/embed",
        "/login",
        "/demo/",
        "/embed-demo.html",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
