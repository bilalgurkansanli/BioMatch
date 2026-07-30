"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  type Theme,
} from "@/lib/theme";

/**
 * ---------------------------------------------------------------------------
 * Tema store'u — React dışı, tek örnek
 * ---------------------------------------------------------------------------
 * Bu dosya `ThemeToggle` içinden ÇIKARILDI. Sebebi: artık temayı değiştirebilen
 * birden fazla bileşen var (bkz. components/ui/cinematic-theme-switcher.tsx) ve
 * her biri kendi `listeners` kümesini tutsaydı ikisi aynı ekranda dururken
 * birinden yapılan değişiklik diğerini haberdar etmezdi — sayfa doğru temaya
 * geçer, ama ikinci düğme eski konumunda kalırdı. Modül seviyesindeki durum
 * import edildiği her yerde AYNI olduğu için tek dosyada durması şart.
 *
 * `useState` + `useEffect` yerine `useSyncExternalStore`: değer React'in değil,
 * BELGENİN. `data-theme` özniteliğini ilk yazan taraf açılış script'i
 * (bkz. lib/theme.ts) ve React'in ondan haberi yok. Kendi kopyasını tutan bir
 * durum, ilk render'da yanlış ikonu çizerdi.
 *
 * Aynı kalıp `useConsent`, `useSidebarCollapsed` ve `useIsMounted` içinde de
 * kullanılıyor; hepsi aynı sebeple.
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

/** Temayı yazar, kaydeder ve tüm aboneleri uyarır. */
function commit(next: Theme): void {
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
}

export interface UseThemeResult {
  theme: Theme;
  isDark: boolean;
  /** Belirli bir temaya geçer. */
  setTheme: (theme: Theme) => void;
  /** Diğer temaya geçer. */
  toggle: () => void;
}

/**
 * Tema durumunu okur ve değiştirir.
 *
 * `next-themes` paketinin `useTheme()` fonksiyonunun bu projedeki karşılığı.
 * O paket kurulmuyor: kendi `class="dark"` özniteliğini ve kendi depolama
 * anahtarını yönetiyor, dolayısıyla `lib/theme.ts` ile İKİ ayrı gerçek kaynak
 * oluşurdu — CSS birini, paket diğerini izler ve tema düğmesi sayfayı
 * boyamadan ikonunu değiştirirdi.
 */
export function useTheme(): UseThemeResult {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = useCallback((next: Theme) => commit(next), []);

  const toggle = useCallback(
    () => commit(theme === "dark" ? "light" : "dark"),
    [theme],
  );

  return { theme, isDark: theme === "dark", setTheme, toggle };
}
