"use client";

import { useEffect } from "react";

/**
 * ---------------------------------------------------------------------------
 * Çekmeceyi PARMAKLA açıp kapatma
 * ---------------------------------------------------------------------------
 * Mobilde kenar çubuğu bir çekmece ve tek açma yolu başlıktaki düğmeydi.
 * Kaydırma, bu kalıbın kullanıcının refleks olarak beklediği hareketi —
 * uygulamalarda çekmece sol kenardan çekilerek açılır.
 *
 * ---------------------------------------------------------------------------
 * NEDEN `touchmove` DİNLENİYOR AMA ENGELLENMİYOR
 * ---------------------------------------------------------------------------
 * `preventDefault` ÇAĞRILMIYOR ve dinleyiciler `passive` kayıtlı. Sebep:
 * jesti engellemek, sayfanın kendi dikey kaydırmasını da bozardı — kullanıcı
 * mesaj listesini kaydırmak isterken hareket çekmeceye gidebilirdi.
 *
 * Bunun yerine YÖN AYRIMI yapılıyor: hareket belirgin biçimde yataysa
 * (|dx| > |dy|) jest sayılıyor, değilse hiç dokunulmuyor ve dikey kaydırma
 * olduğu gibi çalışmaya devam ediyor.
 *
 * ---------------------------------------------------------------------------
 * AÇMA YALNIZCA KENARDAN
 * ---------------------------------------------------------------------------
 * Ekranın herhangi bir yerinden sağa kaydırmak çekmeceyi açsaydı, sohbet
 * içinde yatay hareket eden her parmak (yanlışlıkla eğik bir kaydırma bile)
 * çekmeceyi açardı. `EDGE_PX` bu yüzden dar: jest ancak sol kenarın ilk 24
 * pikselinden başlarsa açma sayılıyor.
 *
 * Kapatma için böyle bir kısıt YOK — çekmece zaten ekranı kaplıyor, sola
 * kaydırmanın başka bir anlamı olamaz.
 * ---------------------------------------------------------------------------
 */

/** Jestin başlaması gereken sol kenar şeridi. */
const EDGE_PX = 24;

/** Jest sayılması için gereken en küçük yatay yol. */
const THRESHOLD_PX = 56;

export function useSwipeDrawer({
  isOpen,
  onOpen,
  onClose,
  enabled = true,
}: {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Masaüstünde çekmece diye bir şey yok; jest de olmamalı. */
  enabled?: boolean;
}): void {
  useEffect(() => {
    if (!enabled) return;

    let baslangicX = 0;
    let baslangicY = 0;
    /** Jest bu dokunuş için geçerli mi? Kenar kuralı burada kararlaşıyor. */
    let izleniyor = false;

    function basla(event: TouchEvent) {
      const dokunus = event.touches[0];
      if (!dokunus) return;

      baslangicX = dokunus.clientX;
      baslangicY = dokunus.clientY;

      /**
       * Çekmece KAPALIYKEN yalnızca kenardan başlayan dokunuş izlenir;
       * AÇIKKEN her yerden — çünkü o an ekranı zaten çekmece kaplıyor.
       */
      izleniyor = isOpen || baslangicX <= EDGE_PX;
    }

    function bitir(event: TouchEvent) {
      if (!izleniyor) return;
      izleniyor = false;

      const dokunus = event.changedTouches[0];
      if (!dokunus) return;

      const dx = dokunus.clientX - baslangicX;
      const dy = dokunus.clientY - baslangicY;

      // Dikey ağırlıklı hareket kaydırmadır, jest değil.
      if (Math.abs(dx) < Math.abs(dy)) return;
      if (Math.abs(dx) < THRESHOLD_PX) return;

      if (dx > 0 && !isOpen) onOpen();
      if (dx < 0 && isOpen) onClose();
    }

    // `passive`: tarayıcıya "kaydırmayı engellemeyeceğim" sözü; jest sırasında
    // sayfanın takılmamasını sağlıyor.
    document.addEventListener("touchstart", basla, { passive: true });
    document.addEventListener("touchend", bitir, { passive: true });

    return () => {
      document.removeEventListener("touchstart", basla);
      document.removeEventListener("touchend", bitir);
    };
  }, [isOpen, onOpen, onClose, enabled]);
}
