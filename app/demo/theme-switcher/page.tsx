import type { Metadata } from "next";

import { CinematicThemeSwitcher } from "@/components/ui/cinematic-theme-switcher";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

/**
 * ---------------------------------------------------------------------------
 * /demo/theme-switcher — sinematik tema anahtarının vitrin sayfası
 * ---------------------------------------------------------------------------
 * Bileşenin kaynağıyla gelen `demo.tsx` dosyasının bu projedeki karşılığı.
 * Ürün akışının parçası DEĞİL; bileşeni tek başına görmek ve iki anahtarın aynı
 * store'u paylaştığını doğrulamak için var (bkz. components/theme/useTheme.ts).
 *
 * Zemin `bg-white dark:bg-[#1d1e1f]` DEĞİL, `bg-background`: sabit renkler
 * projenin iki temasını da yok sayıyordu. Jetonu kullanınca sayfa, anahtarın
 * kendisi çevirdiği temayla birlikte değişiyor — asıl gösterilmek istenen şey
 * de bu.
 *
 * SİLİNEBİLİR: ürün için gerekli değil.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  // Vitrin sayfası arama sonuçlarında görünmemeli.
  robots: { index: false, follow: false },
};

export default function ThemeSwitcherDemoPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-background px-6 py-16 transition-colors duration-300">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-xl font-semibold">Sinematik tema anahtarı</h1>
        <p className="max-w-sm text-sm leading-relaxed text-muted">
          Anahtar, uygulamanın gerçek temasını çeviriyor. Sayfanın zemini ve
          aşağıdaki sade düğme aynı store&apos;u dinlediği için birlikte
          değişiyor.
        </p>
      </div>

      <CinematicThemeSwitcher />

      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <span className="text-xs text-muted">Başlıktaki sade düğme:</span>
        <ThemeToggle className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground" />
      </div>
    </main>
  );
}
