"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * ---------------------------------------------------------------------------
 * "Misafir olarak devam et" tercihi
 * ---------------------------------------------------------------------------
 * Açılış ekranı her yenilemede tekrar çıkmasın diye seçim tarayıcıda saklanır.
 *
 * Bu bir YETKİ DEĞİL, tercih. Sınırları belirleyen tek şey sunucudaki oturum
 * doğrulaması (bkz. lib/chat/tier.ts). Buradaki değeri silmek ya da elle
 * yazmak kimseye fazladan hak kazandırmaz — yalnızca açılış ekranını gösterir
 * ya da gizler.
 *
 * `useState` + `useEffect` yerine `useSyncExternalStore`: değer React'in
 * değil, `localStorage`'ın. Sunucu anlık görüntüsü daima "seçilmedi" olduğu
 * için ilk render iki tarafta aynı çıkıyor ve hidrasyon uyarısı doğmuyor.
 * ---------------------------------------------------------------------------
 */

const STORAGE_KEY = "biomatch.guest";

const listeners = new Set<() => void>();

/** `undefined` "henüz okunmadı" demektir. */
let snapshot: boolean | undefined;

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Gizli sekmede ya da depolama kapalıyken erişim hata fırlatabilir.
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  // `storage` yalnızca DİĞER sekmelerde tetiklenir.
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
 * Sunucuda daima `false`: açılış ekranı sunucu HTML'ine dahil edilir.
 *
 * Tersi seçilseydi (varsayılan "seçilmiş") giriş yapmamış her kullanıcı önce
 * sohbeti görür, sonra ekran üstüne kapanırdı — kapı olması gereken şeyin
 * sonradan çakılması.
 */
function getServerSnapshot(): boolean {
  return false;
}

export function useGuestMode(): {
  /** Kullanıcı daha önce "misafir olarak devam et" dedi mi? */
  isGuestAccepted: boolean;
  accept: () => void;
  /** Tercihi siler; açılış ekranı tekrar çıkar. */
  reset: () => void;
} {
  const isGuestAccepted = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const accept = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /**
       * Yazamamak akışı DURDURMAZ. Gizli sekmede tercih kalıcı olmaz, yani
       * açılış ekranı bir sonraki yenilemede tekrar çıkar — can sıkıcı ama
       * kullanıcıyı içeri alamamaktan iyi.
       */
    }

    snapshot = true;
    for (const listener of listeners) listener();
  }, []);

  /**
   * Çıkış yapıldığında çağrılır: kullanıcı hesabından çıktıysa eski "misafir
   * olarak devam et" tercihi artık onun kararı sayılmaz — o tercihi giriş
   * yapmadan ÖNCE vermişti. Silinmeseydi çıkış, kullanıcıyı giriş ekranına
   * değil doğrudan misafir sohbetine düşürürdü.
   */
  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Depolama kapalı; tercih zaten kalıcı değil.
    }

    snapshot = false;
    for (const listener of listeners) listener();
  }, []);

  return { isGuestAccepted, accept, reset };
}
