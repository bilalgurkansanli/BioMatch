"use client";

import { Moon, Sun } from "lucide-react";

import { useTheme } from "./useTheme";

/**
 * ---------------------------------------------------------------------------
 * Tema düğmesi — ikon boyutunda, başlıkta duran sade sürüm
 * ---------------------------------------------------------------------------
 * Durum yönetimi burada DEĞİL: `useTheme` içinde (bkz. components/theme/useTheme.ts).
 * Bu bileşen artık yalnızca doğru ikonu ve etiketi çiziyor.
 * ---------------------------------------------------------------------------
 */

export function ThemeToggle({ className }: { className?: string }) {
  const { isDark, toggle } = useTheme();

  return (
    <button
      type="button"
      onClick={toggle}
      /**
       * Etiket YAPILACAK işi söyler, mevcut durumu değil: ekran okuyucu
       * kullanıcısı için "koyu tema" belirsiz — açık mı, açılacak mı?
       */
      aria-label={isDark ? "Açık temaya geç" : "Koyu temaya geç"}
      title={isDark ? "Açık temaya geç" : "Koyu temaya geç"}
      className={className}
    >
      {isDark ? (
        <Sun className="size-4" aria-hidden />
      ) : (
        <Moon className="size-4" aria-hidden />
      )}
    </button>
  );
}
