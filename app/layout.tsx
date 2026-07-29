import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

import { Analytics } from "@/components/analytics/Analytics";
import { CookieBanner } from "@/components/analytics/CookieBanner";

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
  title: {
    default: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
    template: "%s | BioMatch",
  },
  description:
    "Sohbet ederek ihtiyacını anlatan, fiyat/performans oranını hesaplayan ve " +
    "Trendyol, Hepsiburada ve Amazon TR üzerinden en iyi 5 ürünü öneren yapay zeka asistanı.",
  keywords: [
    "fiyat karşılaştırma",
    "yapay zeka alışveriş asistanı",
    "fiyat performans",
    "Trendyol",
    "Hepsiburada",
    "Amazon TR",
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Sohbet arayüzü mobilde tam ekran çalışacağı için tema rengini de eşitliyoruz.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#020617" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/*
        `h-dvh` yerine `min-h-full` + flex kullanıyoruz: sohbet ekranı kendi
        yüksekliğini yönetecek, diğer sayfalar normal akışta kalacak.
      */}
      <body className="flex min-h-full flex-col bg-background text-foreground">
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
