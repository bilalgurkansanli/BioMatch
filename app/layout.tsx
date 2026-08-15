import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";

import "./globals.css";

import { Analytics } from "@/components/analytics/Analytics";
import { CookieBanner } from "@/components/analytics/CookieBanner";
import { siteUrl } from "@/lib/site";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/lib/theme";

/**
 * Uygulama genelinde kullanılan fontlar. `next/font` fontları build sırasında
 * self-host eder; bu sayede harici istek yapılmaz ve CLS (layout shift) oluşmaz.
 */
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  /**
   * Meta verideki göreli adreslerin (kanonik adres, paylaşım görselleri)
   * çözüleceği taban. Tanımlı olmadığında Next bunları `localhost`'a çözüyor
   * ve hata VERMİYOR — yanlış adres sessizce üretime çıkıyor.
   *
   * Kaynak `robots.txt` ve `sitemap.xml` ile AYNI (bkz. lib/site.ts): üçünün
   * farklı alan adı söylemesi, arama motoruna aynı siteyi üç ayrı site gibi
   * göstermenin en kolay yolu olurdu.
   */
  metadataBase: new URL(siteUrl()),
  title: {
    default: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
    template: "%s | BioMatch",
  },
  /**
   * Metin kaynağın GERÇEĞİNİ söylemeli. Ürün linkleri Akakçe'ye gidiyor
   * (bkz. lib/products/scrapers/akakce.ts) ve öneri sayısı sabit değil —
   * "Trendyol, Hepsiburada ve Amazon TR üzerinden en iyi 5 ürün" demek
   * arama sonucunda görülenle uyuşmayan bir vaat kuruyordu.
   */
  description:
    "Sohbet ederek ihtiyacını anlatan, fiyat/performans oranını hesaplayan ve " +
    "Türkiye'deki mağazaların fiyatlarını karşılaştırıp en uygun ürünleri " +
    "öneren yapay zeka asistanı.",
  keywords: [
    "fiyat karşılaştırma",
    "yapay zeka alışveriş asistanı",
    "fiyat performans",
    "en ucuz fiyat",
    "ürün önerisi",
  ],

  /**
   * KANONİK ADRES.
   *
   * Aynı içerik birden fazla adresten açılabiliyor: alan adının `www`'lu ve
   * `www`'suz hâli, Vercel'in dağıtım başına verdiği rastgele önizleme adresi,
   * sonuna izleme parametresi eklenmiş bağlantılar. Arama motoru bunları ayrı
   * sayfalar sanarsa değeri böler. Bu satır asıl adresi tek bir yerden
   * söylüyor; taban `metadataBase` ile aynı kaynaktan geliyor (lib/site.ts).
   */
  alternates: { canonical: "/" },

  /**
   * ---------------------------------------------------------------------------
   * SNIPPET KONTROLLERİ — yanıt motorlarına açık izin
   * ---------------------------------------------------------------------------
   * Bu üç değer, Google'ın bir sayfayı AI Overviews ve zengin sonuçlarda ne
   * kadar gösterebileceğini belirliyor. Yaygın yanlış inanışın aksine
   * `Google-Extended` bunun kolu DEĞİL: o yalnızca modelin eğitimi/temellenmesi
   * için; ÖZETTE ne kadar metin gösterilebileceğini `max-snippet` söylüyor.
   *
   * `max-snippet: -1`  — özet uzunluğuna sınır yok. Varsayılan davranışta
   *                      Google kısa bir parça alıyor; sınırsız izin, cevabın
   *                      tamamının alıntılanabilmesi demek.
   * `max-image-preview: "large"` — TEK GERÇEK KAZANÇ. Varsayılan `standard`
   *                      ve büyük görsel önizlemesi ancak açıkça istenince
   *                      geliyor.
   * `max-video-preview: -1` — video yok ama alan tamamlanıyor; ileride
   *                      eklenirse ayrıca hatırlanması gereken bir şey kalmasın.
   *
   * SAYFA DÜZEYİ EZİYOR: `/login`, `/embed`, `/s/{token}` ve `/demo/*` kendi
   * `robots: { index: false }` değerlerini taşıyor ve buradaki izin onları
   * etkilemiyor. Yani "her şeye izin verdik" değil, "dizine açık olanlarda
   * kısıtlama yok" demek.
   */
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },

  /**
   * AÇILIŞ GRAFİĞİ (Open Graph) — bağlantı paylaşıldığında görünen kart.
   *
   * WhatsApp, X, LinkedIn ve Slack bu etiketleri okuyor. Yokken paylaşılan
   * bağlantı çıplak bir URL olarak görünüyordu; hangi siteye gittiğini
   * anlamayan kimse tıklamıyor. Uygulamanın büyümesi büyük ölçüde
   * "birine gönderilen bir bağlantı"ya bağlı olduğu için bu kart, arama
   * motoru sıralamasından daha doğrudan bir kazanç.
   *
   * `images` YAZILMIYOR: `app/opengraph-image.tsx` dosyası varken Next bu alanı
   * kendisi dolduruyor ve mutlak adresini `metadataBase`ten üretiyor. Elle
   * yazmak, iki yerin ayrışabildiği bir tekrar olurdu.
   */
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "BioMatch",
    title: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
    description:
      "Ne aradığını anlat; fiyat/performans sırasına göre en uygun ürünleri " +
      "bulayım. Türkiye'deki mağazaların fiyatlarını karşılaştırır.",
    url: "/",
  },

  /**
   * X (Twitter) kartı. `summary_large_image` seçildi çünkü açılış görseli
   * 1200×630 — küçük kart onu kare bir kutuya kırpar ve içindeki yazı okunmaz
   * hâle gelirdi.
   */
  twitter: {
    card: "summary_large_image",
    title: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
    description:
      "Ne aradığını anlat; fiyat/performans sırasına göre en uygun ürünleri " +
      "bulayım.",
  },

  applicationName: "BioMatch",
  /** Ana ekrana eklenince görünecek ad ve tam ekran davranışı. */
  appleWebApp: {
    capable: true,
    title: "BioMatch",
    statusBarStyle: "black-translucent",
  },

  /**
   * Telefon numarası ALGILAMA KAPALI.
   *
   * iOS Safari, metin içinde rakam dizisi görünce onu kendiliğinden aranabilir
   * bir bağlantıya çeviriyor. Bu uygulamada her ekran fiyat ve model numarası
   * dolu ("Logitech G502 X", "8.998,00 TL"); telefon numarası sanılan bu
   * diziler mavi renge boyanıp tıklanabilir hâle geliyor ve fiyatın üstüne
   * basan kullanıcı arama ekranına düşüyordu.
   */
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  /**
   * ÇENTİK VE EV DÜĞMESİ ÇUBUĞU — `viewport-fit=cover`.
   *
   * Bu değer olmadan iOS, sayfayı güvenli alanın İÇİNE sıkıştırıyor: çentikli
   * bir telefonda üstte ve altta uygulamanın hiç boyayamadığı beyaz/siyah
   * şeritler kalıyor ve tam ekran çalışan sohbet arayüzü kesik görünüyor.
   *
   * `cover` ile sayfa ekranın tamamını kaplıyor; karşılığında güvenli alanı
   * artık BİZ yönetmek zorundayız. `env(safe-area-inset-*)` değerleri ancak bu
   * ayarla anlamlı bir sayı döndürüyor (bkz. app/globals.css) — ayar olmadan
   * hepsi sıfır geliyor, yani güvenli alan koduna eklenen her satır sessizce
   * hiçbir şey yapmıyordu.
   *
   * `maximumScale` / `userScalable` BİLEREK verilmedi: yakınlaştırmayı kapatmak
   * az gören kullanıcı için erişilebilirliği doğrudan kırar. Girdi alanına
   * odaklanınca oluşan istenmeyen yakınlaştırma, yazı boyutu 16 pikselin üstüne
   * çıkarılarak çözüldü (bkz. components/chat/ChatInput.tsx).
   */
  viewportFit: "cover",
  /**
   * Sohbet arayüzü mobilde tam ekran çalışıyor; adres çubuğu sayfanın zeminiyle
   * aynı renkte olmalı.
   *
   * `prefers-color-scheme` ile İKİ DEĞER verilmiyor artık: tema işletim
   * sisteminden değil kullanıcının seçiminden geliyor (bkz. lib/theme.ts).
   * Burada basılan tek değer varsayılana aittir; kullanıcı açık temayı seçmişse
   * etiketi hem açılış script'i hem de tema düğmesi güncelliyor.
   */
  themeColor: THEME_COLORS.dark,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      /**
       * Sunucu `data-theme` YAZMAZ; onu açılış script'i ilk boyamadan önce
       * yazıyor. React hidrasyonda özniteliği kendi çıktısıyla karşılaştırıp
       * uyuşmazlık bildirir — beklenen ve doğru olan fark bu, o yüzden
       * susturuluyor. Uyarı yalnızca `<html>` etiketinin KENDİ öznitelikleri
       * için susar; içerideki hiçbir uyumsuzluğu gizlemez.
       */
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/*
        `h-dvh` yerine `min-h-full` + flex kullanıyoruz: sohbet ekranı kendi
        yüksekliğini yönetecek, diğer sayfalar normal akışta kalacak.
      */}
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {/*
          Tema, sayfanın geri kalanından ÖNCE kurulmalı. `beforeInteractive`
          script'i Next.js her koşulda `<head>` içine enjekte ediyor (nerede
          yazıldığından bağımsız), dolayısıyla burada durması yalnızca kök
          düzende olma şartını karşılıyor.
        */}
        <Script
          id="biomatch-theme"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />

        {children}

        {/*
          İkisi de kök düzende: `/` ve `/embed` dahil her sayfada aynı kural
          geçerli olsun. `Analytics` onay verilmemişken hiçbir şey çizmez, yani
          gömülü sürümde de izinsiz bir istek çıkmaz.
        */}
        <CookieBanner />
        <Analytics />
      </body>
    </html>
  );
}
