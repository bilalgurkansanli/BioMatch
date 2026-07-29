"use client";

import { useCallback, useSyncExternalStore } from "react";

import { Moon, Sun } from "lucide-react";

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  type Theme,
} from "@/lib/theme";

/**
 * ---------------------------------------------------------------------------
 * Tema düğmesi
 * ---------------------------------------------------------------------------
 * `useState` + `useEffect` yerine `useSyncExternalStore`: değer React'in değil,
 * BELGENİN. `data-theme` özniteliğini ilk yazan taraf açılış script'i
 * (bkz. lib/theme.ts) ve React'in ondan haberi yok. Kendi kopyasını tutan bir
 * durum, ilk render'da yanlış ikonu çizerdi.
 *
 * Aynı kalıp `useGuestMode` içinde de kullanılıyor; ikisi de aynı sebeple.
 * ---------------------------------------------------------------------------
 */

const listeners = new Set<() => void>();

/** `undefined` "henüz okunmadı" demektir. */
let snapshot: Theme | undefined;

function read(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  /**
   * `storage` yalnızca DİĞER sekmelerde tetiklenir. Dinlenmesinin sebebi:
   * kullanıcı iki sekme açıkken birinde temayı değiştirdiğinde diğeri eski
   * ikonu göstermeye devam ediyordu.
   */
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;

    const next: Theme = event.newValue === "light" ? "light" : "dark";
    applyTheme(next);

    snapshot = next;
    listener();
  };

  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): Theme {
  if (snapshot === undefined) snapshot = read();
  return snapshot;
}

/**
 * Sunucu daima varsayılanı çizer.
 *
 * Kullanıcı açık temayı seçmişse istemcideki değer bundan farklı olur; bu bir
 * hidrasyon hatası DEĞİL — `useSyncExternalStore` hidrasyonu sunucu anlık
 * görüntüsüyle yapıp hemen ardından gerçek değerle yeniden çiziyor. Sayfanın
 * kendisi zaten doğru temada: onu boyayan CSS, açılış script'inin yazdığı
 * özniteliğe bakıyor. Burada geç kalan tek şey düğmenin ikonu.
 */
function getServerSnapshot(): Theme {
  return DEFAULT_THEME;
}

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";

    applyTheme(next);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /**
       * Yazamamak temayı UYGULAMAYI engellemez; yalnızca kalıcı olmaz. Gizli
       * sekmede kullanıcı temayı değiştirebilsin, sadece bir sonraki açılışta
       * varsayılana dönsün.
       */
    }

    snapshot = next;
    for (const listener of listeners) listener();
  }, [theme]);

  const isDark = theme === "dark";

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
