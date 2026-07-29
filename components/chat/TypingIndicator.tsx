"use client";

import { useEffect, useState } from "react";

import { Logo } from "@/components/brand/Logo";

/**
 * ---------------------------------------------------------------------------
 * "Yazıyor" göstergesi
 * ---------------------------------------------------------------------------
 * Yalnızca üç zıplayan nokta vardı. Sorun şu: bir tavsiye turu 15-20 saniye
 * sürebiliyor (kategori sayfası çekimi + Claude çağrıları) ve o süre boyunca
 * hareketsiz üç nokta, kullanıcıya "takıldı mı?" dedirtiyor.
 *
 * Aşama metinleri o boşluğu dolduruyor. Metinler GERÇEK sırayı yansıtıyor —
 * uydurma bir ilerleme çubuğu değil: önce mesaj anlaşılıyor, sonra kaynaklar
 * taranıyor, sonra adaylar karşılaştırılıyor. Sıra kabaca doğru olduğu için
 * kullanıcıya yalan söylemiyor; yine de KESİN aşama bildirmiyor, çünkü sunucu
 * ara durum yayınlamıyor ve uydurulmuş bir kesinlik güvene zarar verir.
 * ---------------------------------------------------------------------------
 */

/**
 * Aşama metinleri ve her birinin ekranda kalma süresi (ms).
 *
 * İlk aşama kısa (anlama ~1-2 sn), orta aşama uzun (asıl bekleme kazıma),
 * son aşama süresiz — asıl yanıt gelene kadar orada kalıyor. Son metnin
 * dönmemesi bilinçli: sürekli değişen bir metin, uzayan beklemeyi gizlemek
 * için oyalıyormuş gibi görünürdü.
 */
const STEPS = [
  { label: "Düşünüyor", holdMs: 2_500 },
  { label: "Araştırılıyor", holdMs: 7_000 },
  { label: "Analiz ediliyor", holdMs: Number.POSITIVE_INFINITY },
] as const;

export function TypingIndicator() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const hold = STEPS[step].holdMs;
    if (!Number.isFinite(hold)) return;

    const timer = setTimeout(() => setStep((current) => current + 1), hold);
    return () => clearTimeout(timer);
  }, [step]);

  return (
    <div className="flex items-start gap-3">
      {/* Asistan avatarıyla aynı işaret; gösterge de asistanın konuşması. */}
      <Logo size={32} className="mt-0.5 shrink-0 rounded-full" />

      <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-surface px-4 py-3">
        {/*
          Ekran okuyucuya SABİT bir metin gidiyor, dönen aşama adı değil.
          Her iki saniyede bir kesilip "Araştırılıyor" duyurulması, ekran
          okuyucu kullanan biri için kesintiden başka bir şey değil.
        */}
        <span className="sr-only">Asistan yanıt hazırlıyor</span>

        <span
          /**
           * `key` aşama numarası: React elemanı değiştirince giriş animasyonu
           * yeniden çalışıyor, metin belirerek geliyor.
           */
          key={step}
          aria-hidden
          className="animate-message-in text-sm text-muted"
        >
          {STEPS[step].label}
        </span>

        <span className="flex items-center gap-1" aria-hidden>
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className="animate-typing-dot size-1.5 rounded-full bg-muted"
              // Noktaların dalga hâlinde hareket etmesi için kademeli gecikme.
              style={{ animationDelay: `${index * 0.16}s` }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}
