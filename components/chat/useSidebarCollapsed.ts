"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * ---------------------------------------------------------------------------
 * Kenar çubuğu daraltma tercihi (yalnızca masaüstü)
 * ---------------------------------------------------------------------------
 * Tercih tarayıcıda saklanıyor: kullanıcı çubuğu daralttıysa her sayfa
 * yenilemesinde yeniden daraltmak zorunda kalmamalı.
 *
 * `useState` + `useEffect` yerine `useSyncExternalStore` — değer React'in
 * değil `localStorage`'ın. Efekt içinde `setState` çağırmak hem cascading
 * render üretiyor hem de projedeki lint kuralına takılıyor; aynı desen
 * `useConsent` ve `useIsMounted` içinde de kullanılıyor.
 * ---------------------------------------------------------------------------
 */

const STORAGE_KEY = "biomatch.sidebar-collapsed";

const listeners = new Set<() => void>();

/** `undefined` "henüz okunmadı" demektir. */
let snapshot: boolean | undefined;

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      snapshot = undefined;
      listener();
    }
  };

  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): boolean {
  if (snapshot === undefined) snapshot = read();
  return snapshot;
}

/**
 * Sunucuda daima AÇIK (daraltılmamış).
 *
 * Tersi seçilseydi çubuk her ilk boyamada dar çizilir, sonra genişlerdi —
 * kullanıcıların çoğu için sebepsiz bir sıçrama.
 */
function getServerSnapshot(): boolean {
  return false;
}

export function useSidebarCollapsed(): {
  isCollapsed: boolean;
  toggle: () => void;
} {
  const isCollapsed = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const toggle = useCallback(() => {
    const next = !getSnapshot();

    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Tercih kalıcı olmaz; oturum içinde yine de çalışır.
    }

    snapshot = next;
    for (const listener of listeners) listener();
  }, []);

  return { isCollapsed, toggle };
}
