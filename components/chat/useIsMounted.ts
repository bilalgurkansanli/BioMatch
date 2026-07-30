"use client";

import { useSyncExternalStore } from "react";

/**
 * ---------------------------------------------------------------------------
 * "Tarayıcıda mıyız?"
 * ---------------------------------------------------------------------------
 * Sunucuda `false`, istemcide montajdan sonra `true` döner.
 *
 * NEDEN GEREKLİ: göreli zaman ("2 saat önce") "şimdi"ye bağlı, yani aynı girdi
 * sunucuda ve istemcide farklı metin üretiyor. Ürün kartları sunucuda da
 * çizilebiliyor (bkz. app/s/[token]/page.tsx — paylaşılan sohbet), dolayısıyla
 * bu metni doğrudan render sırasında hesaplamak hidrasyon uyuşmazlığı demek.
 *
 * NEDEN `useEffect` + `setState` DEĞİL: aynı işi yapıyor ama efekt gövdesinde
 * senkron `setState` cascading render tetikliyor ve projenin lint kuralı bunu
 * (haklı olarak) reddediyor — React'ın kendi tavsiyesi de bu
 * (react.dev/learn/you-might-not-need-an-effect).
 *
 * `useSyncExternalStore` tam bu iş için var: SUNUCU anlık görüntüsü ile
 * İSTEMCİ anlık görüntüsünün farklı olabildiği tek API. React hidrasyon
 * sırasında sunucu değerini kullanıyor (ağaç birebir eşleşiyor), ardından
 * istemci değeriyle yeniden çiziyor.
 * ---------------------------------------------------------------------------
 */

/**
 * Abonelik YOK: değer bir kez `false`'tan `true`'ya geçiyor ve bunu React'ın
 * kendi montaj döngüsü zaten yapıyor. Fonksiyon modül düzeyinde ve sabit —
 * her render'da yeni bir referans verilseydi React aboneliği boşuna kurup
 * bozardı.
 */
function subscribe(): () => void {
  return () => {};
}

const getSnapshot = (): boolean => true;
const getServerSnapshot = (): boolean => false;

export function useIsMounted(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
