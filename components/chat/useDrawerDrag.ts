"use client";

import { useEffect, type RefObject } from "react";

/**
 * ---------------------------------------------------------------------------
 * Çekmeceyi PARMAKLA SÜRÜKLEME
 * ---------------------------------------------------------------------------
 * Önceki sürüm yalnızca bir JEST tanıyordu: parmak kalktığında yönü ölçüp
 * çekmeceyi açıyor ya da kapatıyordu. Panel hareket boyunca hiç kıpırdamıyor,
 * sonunda kendi başına kayıyordu.
 *
 * Buradaki fark dokunma hissi: panel parmağı ANLIK olarak takip ediyor.
 * Kullanıcı yarı yolda durursa panel yarı yolda duruyor, geri çekerse geri
 * geliyor. Bu, çekmece metaforunu gerçekten kuran şey — animasyonun süresi ya
 * da eğrisi değil.
 *
 * ---------------------------------------------------------------------------
 * SÜRÜKLERKEN GEÇİŞ KAPATILIYOR
 * ---------------------------------------------------------------------------
 * CSS geçişi (bkz. globals.css) açıkken her `transform` yazımı 340 ms'lik bir
 * animasyon başlatıyor; parmak hareketi bu yüzden gecikmeli ve sünger gibi
 * hissediliyordu. Sürükleme boyunca `transition: none` yazılıyor, bırakınca
 * geri veriliyor — böylece takip anlık, oturma animasyonlu oluyor.
 *
 * ---------------------------------------------------------------------------
 * BIRAKINCA KARAR: MESAFE **VEYA** HIZ
 * ---------------------------------------------------------------------------
 * Yalnızca mesafeye bakmak, hızlı bir fiskeyi ("flick") yok sayardı: kullanıcı
 * paneli hızla itip bırakıyor ama yarıyı geçmediği için panel geri kapanıyor —
 * telefon kullanan herkesin yanlış bulacağı bir davranış.
 *
 * Bu yüzden iki ölçüt: yolun yarısını geçtiyse VEYA yeterince hızlıysa jest
 * tamamlanmış sayılıyor. Hız, son hareketin piksel/ms cinsinden ölçümü.
 * ---------------------------------------------------------------------------
 */

/** Jestin başlayabileceği sol kenar şeridi (çekmece kapalıyken). */
const EDGE_PX = 28;

/** Bu hızın üstündeki bırakma, mesafeye bakılmaksızın jesti tamamlar (px/ms). */
const FLICK_VELOCITY = 0.4;

/** Yatay mı dikey mi olduğuna karar vermek için gereken en küçük yol. */
const YON_ESIGI_PX = 8;

export function useDrawerDrag({
  asideRef,
  overlayRef,
  isOpen,
  onOpen,
  onClose,
  enabled = true,
}: {
  asideRef: RefObject<HTMLElement | null>;
  overlayRef: RefObject<HTMLElement | null>;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  enabled?: boolean;
}): void {
  useEffect(() => {
    if (!enabled) return;

    const aside = asideRef.current;
    if (!aside) return;

    /** Panel genişliği — sürüklemenin ölçeği. */
    let genislik = 0;
    let baslangicX = 0;
    let baslangicY = 0;
    let sonX = 0;
    let sonZaman = 0;
    let hiz = 0;

    /** Bu dokunuş bizi ilgilendiriyor mu? */
    let aday = false;
    /** Yön kararı verildi mi ve yatay mı? */
    let yonBelli = false;
    let yatay = false;

    const overlay = () => overlayRef.current;

    function stilUygula(kayma: number) {
      // `kayma`: 0 = tam açık, -genislik = tam kapalı.
      aside!.style.transition = "none";
      /**
       * `translate`, `transform` DEĞİL. Tailwind v4 `translate-x-*` sınıflarını
       * bağımsız `translate` özelliğiyle üretiyor; `transform` yazıldığında
       * ikisi ÜST ÜSTE BİNİYOR (ölçüldü: sınıftan -288 + satır içinden -60 =
       * -348 piksel). Aynı özelliği yazınca satır içi stil temiz biçimde
       * kazanıyor.
       */
      aside!.style.translate = `${kayma}px 0`;

      const o = overlay();
      if (o) {
        o.style.transition = "none";
        // Karartma panelin ne kadarının göründüğüyle orantılı.
        o.style.opacity = String(1 + kayma / genislik);
      }
    }

    /** Elle yazılan stiller silinir; kontrol yeniden sınıflara ve CSS'e döner. */
    function stilTemizle() {
      aside!.style.transition = "";
      aside!.style.translate = "";

      const o = overlay();
      if (o) {
        o.style.transition = "";
        o.style.opacity = "";
      }
    }

    function basla(event: TouchEvent) {
      const d = event.touches[0];
      if (!d) return;

      genislik = aside!.getBoundingClientRect().width || 288;
      baslangicX = d.clientX;
      baslangicY = d.clientY;
      sonX = d.clientX;
      sonZaman = event.timeStamp;
      hiz = 0;
      yonBelli = false;
      yatay = false;

      /**
       * Kapalıyken YALNIZCA sol kenardan; açıkken her yerden. Kapalıyken her
       * yerden kabul edilseydi, sohbette yatay hareket eden her parmak
       * çekmeceyi çekmeye başlardı.
       */
      aday = isOpen || d.clientX <= EDGE_PX;
    }

    function hareket(event: TouchEvent) {
      if (!aday) return;

      const d = event.touches[0];
      if (!d) return;

      const dx = d.clientX - baslangicX;
      const dy = d.clientY - baslangicY;

      /**
       * YÖN BİR KEZ KARARLAŞIYOR. Her karede yeniden bakılsaydı, çapraz bir
       * hareket sırasında panel bir tutup bir bırakırdı.
       */
      if (!yonBelli) {
        if (Math.abs(dx) < YON_ESIGI_PX && Math.abs(dy) < YON_ESIGI_PX) return;
        yonBelli = true;
        yatay = Math.abs(dx) > Math.abs(dy);
        // Dikey hareket kaydırmadır; bırakıyoruz ki sayfa normal kaysın.
        if (!yatay) aday = false;
        if (!yatay) return;
      }

      const gecen = event.timeStamp - sonZaman;
      if (gecen > 0) hiz = (d.clientX - sonX) / gecen;
      sonX = d.clientX;
      sonZaman = event.timeStamp;

      /**
       * Kayma DEĞER ARALIĞINA SIKIŞTIRILIYOR: panel ne tam açıktan sağa taşar
       * ne de tam kapalıdan sola. Sıkıştırma olmasaydı kullanıcı paneli
       * ekranın dışına sürükleyebilir ve geri getiremezdi.
       */
      const ham = isOpen ? dx : dx - genislik;
      stilUygula(Math.max(-genislik, Math.min(0, ham)));
    }

    function bitir() {
      if (!aday || !yonBelli || !yatay) {
        aday = false;
        return;
      }

      aday = false;

      const dx = sonX - baslangicX;
      const yariYol = genislik / 2;

      // Mesafe VEYA hız — gerekçesi başlıktaki notta.
      const tamamlandi =
        Math.abs(dx) > yariYol || Math.abs(hiz) > FLICK_VELOCITY;

      stilTemizle();

      if (!tamamlandi) return;

      if (!isOpen && dx > 0) onOpen();
      if (isOpen && dx < 0) onClose();
    }

    // `passive`: kaydırmayı engellemeyeceğimize dair söz; jest sırasında sayfa
    // takılmıyor. Yön ayrımı zaten dikey hareketi bize almıyor.
    document.addEventListener("touchstart", basla, { passive: true });
    document.addEventListener("touchmove", hareket, { passive: true });
    document.addEventListener("touchend", bitir, { passive: true });
    document.addEventListener("touchcancel", bitir, { passive: true });

    return () => {
      document.removeEventListener("touchstart", basla);
      document.removeEventListener("touchmove", hareket);
      document.removeEventListener("touchend", bitir);
      document.removeEventListener("touchcancel", bitir);
      stilTemizle();
    };
  }, [asideRef, overlayRef, isOpen, onOpen, onClose, enabled]);
}
