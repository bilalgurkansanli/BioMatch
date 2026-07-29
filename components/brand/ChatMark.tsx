"use client";

import { useId } from "react";

/**
 * ---------------------------------------------------------------------------
 * Sohbet işareti — logonun alt gövdesi
 * ---------------------------------------------------------------------------
 * BioMatch logosu iki yuvarlak gövdenin üst üste binmesiyle bir "B" kuruyor.
 * Bu bileşen ALT gövdeyi tek başına çiziyor ve altına bir kuyruk ekliyor:
 * sol kenar aşağı doğru uzayıp sivriliyor, böylece şekil konuşma balonu
 * olarak okunuyor. Kuyruksuz hâlinde yalnızca yuvarlak bir "D" gibi
 * duruyordu.
 *
 * Neden PNG'den kırpılmadı: logo bir raster dosya (`/brand/logo-icon.png`).
 * 14 piksellik bir liste ikonu için raster kırpmak bulanık kenar demek.
 *
 * RENK: logodaki yeşil→amber gradyanı. Kontur `currentColor` DEĞİL çünkü
 * marka işaretinin kimliği renginde; gri bir kopyası aynı şey olmazdı.
 * ---------------------------------------------------------------------------
 */

interface ChatMarkProps {
  className?: string;
}

/**
 * Logodan okunan iki uç renk. Tema değişkenlerine bağlanmadılar bilinçli
 * olarak: `--brand` açık ve koyu temada FARKLI değerler alıyor (#2dd4a7 /
 * #00875f) ve marka işaretinin temaya göre renk değiştirmesi doğru olmaz —
 * logo her iki temada da aynı görünüyor, işaret de öyle görünmeli.
 */
const GRADIENT_FROM = "#2fd39f";
const GRADIENT_TO = "#f5a623";

export function ChatMark({ className }: ChatMarkProps) {
  /**
   * Gradyan kimliği ÖRNEK BAŞINA benzersiz. Sabit bir kimlik kullanılsaydı
   * aynı sayfada onlarca liste satırı aynı `id`yi tanımlar, tarayıcı ilkini
   * seçer ve DOM geçersiz olurdu.
   */
  const gradientId = useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={className}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={GRADIENT_FROM} />
          <stop offset="100%" stopColor={GRADIENT_TO} />
        </linearGradient>
      </defs>

      {/*
        Sol kenar düz ve AŞAĞI UZUYOR (y=6'dan 21'e), sağ taraf yarım daire.
        Alt kenar (8,17.5) noktasından sol alttaki (5,21) ucuna eğimli iniyor —
        balonun kuyruğu bu eğim.
      */}
      <path
        d="M5 6 H12.5 a5.75 5.75 0 0 1 0 11.5 H8 L5 21 Z"
        stroke={`url(#${gradientId})`}
      />
    </svg>
  );
}
