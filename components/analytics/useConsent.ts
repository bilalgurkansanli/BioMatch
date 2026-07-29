"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  CONSENT_STORAGE_KEY,
  type ConsentChoice,
  type ConsentState,
} from "@/lib/analytics/consent";

/**
 * Çerez kararını okur/yazar.
 *
 * `useSyncExternalStore`: değer React'in değil `localStorage`'ın. Sunucu anlık
 * görüntüsü daima `null` ("karar verilmedi") olduğu için ilk render iki tarafta
 * aynı çıkıyor ve hidrasyon uyarısı doğmuyor.
 */

const listeners = new Set<() => void>();

/** `undefined` "henüz okunmadı" demektir; `null` "karar verilmedi". */
let snapshot: ConsentState | undefined;

function read(): ConsentState {
  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    return stored === "accepted" || stored === "rejected" ? stored : null;
  } catch {
    /**
     * Depolama kapalıysa karar HATIRLANAMAZ. Bu durumda `null` dönmek, bandı
     * her açılışta göstermek demek — can sıkıcı ama doğru taraf: hatırlanmayan
     * bir onayı "verilmiş" saymak, izinsiz izlemek olurdu.
     */
    return null;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONSENT_STORAGE_KEY) {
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

function getSnapshot(): ConsentState {
  if (snapshot === undefined) snapshot = read();
  return snapshot;
}

function getServerSnapshot(): ConsentState {
  return null;
}

export function useConsent(): {
  consent: ConsentState;
  decide: (choice: ConsentChoice) => void;
} {
  const consent = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const decide = useCallback((choice: ConsentChoice) => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, choice);
    } catch {
      // Kaydedilemedi; band bir sonraki açılışta tekrar çıkar.
    }

    snapshot = choice;
    for (const listener of listeners) listener();
  }, []);

  return { consent, decide };
}
