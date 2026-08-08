"use client";

import { useEffect, useRef } from "react";

import { X } from "lucide-react";

import type { PolicyDocument } from "@/lib/legal/policy";

/**
 * ---------------------------------------------------------------------------
 * Politika penceresi
 * ---------------------------------------------------------------------------
 * Metin AYRI BİR SAYFADA DEĞİL, giriş ekranının üstünde açılan bir pencerede.
 * Sebep: onay bu ekranda alınıyor. Metni başka bir sekmeye göndermek, onay
 * kutusunu okunmamış bir bağlantının yanında bırakmak olurdu — kullanıcı
 * ekrandan ayrılınca geri dönme oranı düşer ve pratikte kimse okumaz.
 *
 * `<dialog>` kullanılıyor, elle kurulmuş bir katman değil — `SettingsDialog`
 * ile aynı gerekçe: odak tuzağı, Esc ile kapanma ve arka planın erişilebilirlik
 * ağacından düşmesi tarayıcıdan bedava geliyor.
 *
 * Gövde KENDİ İÇİNDE kayıyor (`overflow-y-auto` + `max-h`): sayfa kaymıyor.
 * Uzun bir metin sayfayı kaydırsaydı, pencere kapandığında kullanıcı giriş
 * ekranının ortasında bir yerde bulurdu kendini.
 * ---------------------------------------------------------------------------
 */

interface PolicyDialogProps {
  /** Gösterilecek metin; `null` ise pencere kapalıdır. */
  document: PolicyDocument | null;
  onClose: () => void;
}

export function PolicyDialog({
  document: policy,
  onClose,
}: PolicyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (policy && !dialog.open) dialog.showModal();
    if (!policy && dialog.open) dialog.close();
  }, [policy]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      // Dış tıklamada kapanır; hedefin dialog'un KENDİSİ olduğu kontrol
      // ediliyor, aksi halde metne her tıklayışta pencere kapanırdı.
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-[2px]"
    >
      {/* İçerik yalnızca pencere açıkken çiziliyor: kapalı bir `<dialog>`'un
          içindeki metin ekran okuyucuya görünmez ama DOM'da durur. */}
      {policy ? (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">{policy.title}</h2>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="scrollbar-thin max-h-[70vh] overflow-y-auto px-4 py-4">
            <div className="flex flex-col gap-5">
              {policy.sections.map((section) => (
                <section key={section.title} className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-semibold">{section.title}</h3>

                  {section.body.map((paragraph) => (
                    <p
                      key={paragraph.slice(0, 40)}
                      className="text-[13px] leading-relaxed text-muted"
                    >
                      {paragraph}
                    </p>
                  ))}
                </section>
              ))}
            </div>

            {/*
              KALICI ADRES — metnin sayfa hâline bağlantı.

              Pencere onayın alındığı yer olarak kalıyor; bu bağlantı onun
              yerine geçmiyor, yanına ekleniyor. Karşılığı iki şey: kullanıcı
              metni yer imine koyabiliyor ya da paylaşabiliyor, ve sayfalar
              öksüz kalmıyor — hiçbir yerden bağlantı verilmeyen bir sayfayı
              arama motoru da zayıf sayar.

              YENİ SEKMEDE açılıyor: aynı sekmede gitmek, kullanıcıyı tam da
              onay vermek üzereyken giriş ekranından koparırdı.
            */}
            <a
              href={policy.id === "privacy" ? "/gizlilik" : "/kosullar"}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-block text-[11px] text-muted underline underline-offset-2 hover:text-foreground"
            >
              Bu metnin kalıcı adresi
            </a>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
