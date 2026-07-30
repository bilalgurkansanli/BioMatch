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
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
