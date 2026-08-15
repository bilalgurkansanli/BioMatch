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
/**
 * Kapalı yollar — hem klasik tarayıcılar hem yapay zeka tarayıcıları için aynı.
 *
 * Tek yerde tutuluyor: iki ayrı listeye yazılsaydı, yarın eklenecek bir kapalı
 * yol birinde unutulur ve kişiye ait bir sayfa yalnızca bir tarayıcı türüne
 * açık kalırdı.
 */
const KAPALI_YOLLAR = [
  "/api/",
  "/auth/",
  /**
   * `/sohbet` ve `/c/` — uygulamanın kendisi. İkisi de giriş kapısının
   * arkasında, yani tarayıcının göreceği tek şey bir yönlendirme. Dizine
   * girmelerinin bir karşılığı yok; ana sayfa artık ürünü anlatan içeriği
   * taşıyor (bkz. app/page.tsx).
   */
  "/sohbet",
  "/c/",
  "/s/",
  "/embed",
  "/login",
  "/demo/",
  "/embed-demo.html",
];

/**
 * ---------------------------------------------------------------------------
 * YAPAY ZEKA TARAYICILARI — AÇIKÇA DAVET EDİLİYOR
 * ---------------------------------------------------------------------------
 * `User-agent: *` kuralı bunları zaten kapsıyordu; yine de tek tek yazılmaları
 * boşuna değil. İki sebep:
 *
 *   1. NİYET BEYANI. Bu botların bir kısmı (özellikle `Google-Extended`)
 *      "yıldız kuralına uyarım ama benim için ayrı bir kural yoksa muhafazakâr
 *      davranırım" biçiminde ele alınıyor. Adı geçen bir izin, örtük izinden
 *      daha güçlü bir sinyal.
 *   2. GÖRÜNÜRLÜK. Yarın biri "yapay zekaya kapatalım mı" diye sorduğunda
 *      cevabın nerede verildiği belli olsun. Şu an cevap "hayır, bilerek
 *      açığız" ve bu bir tercih — dosyada görünmeli.
 *
 * KAPSAM AYNI: bu botlar da kişiye ait sayfaları göremiyor. Aynı `KAPALI_YOLLAR`
 * listesini kullanıyorlar; "yapay zekaya açtık" demek "her şeye açtık" demek
 * değil.
 *
 * Liste iki aileden oluşuyor ve ayrımı bilmek önemli:
 *   • EĞİTİM/TARAMA: GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended
 *   • CANLI ARAMA: OAI-SearchBot, PerplexityBot, ChatGPT-User, Claude-User
 * İkincisi kullanıcı bir soru sorduğunda O AN siteye bakan taraf; bir ürünün
 * "yapay zeka bana bundan bahsetti" yoluyla bulunması büyük ölçüde onlara bağlı.
 */
const YAPAY_ZEKA_TARAYICILARI = [
  // Eğitim ve genel tarama
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Amazonbot",
  /**
   * `Bytespider` LİSTEDE DEĞİL ve bu bilinçli: belgelenmiş robots.txt
   * uyumsuzluğu geçmişi var ve Türkçe bir alışveriş asistanı için alıntı
   * karşılığı yok. Kurallara uymayan bir botu adıyla davet etmenin anlamı
   * olmazdı; yıldız kuralı zaten onu da kapsıyor.
   */
  "meta-externalagent",
  // Kullanıcı sorusu anında siteye bakanlar
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Perplexity-User",
  "Claude-User",
  "Claude-SearchBot",
  "cohere-ai",
  "YouBot",
];

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();

  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: KAPALI_YOLLAR },
      {
        userAgent: YAPAY_ZEKA_TARAYICILARI,
        allow: "/",
        disallow: KAPALI_YOLLAR,
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
