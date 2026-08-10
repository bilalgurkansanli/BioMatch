"use client";

import { useEffect, useRef, useState } from "react";

import { ExternalLink } from "lucide-react";

/**
 * ---------------------------------------------------------------------------
 * "Diğer projelerim" — SİTEDEN ÇIKAN tek bağlantı, onay penceresiyle
 * ---------------------------------------------------------------------------
 * Başlıkta duran bu düğme, komşularıyla (geçici sohbet, tema) aynı görünüyordu
 * ama onlardan tamamen farklı bir şey yapıyor: kullanıcıyı BAŞKA BİR SİTEYE
 * götürüyor. Ürünün içinde gezindiğini sanan kişi kendini bir portföy sitesinde
 * buluyordu — beklemediği bir yere düşmek, bir arayüzün yapabileceği en
 * sinir bozucu şeylerden biri.
 *
 * Onay penceresi bu boşluğu kapatıyor: gidilecek adres AÇIKÇA yazılı, karar
 * kullanıcıda ve vazgeçmek tek tık.
 *
 * ---------------------------------------------------------------------------
 * NEDEN ARTIK `<a>` DEĞİL `<button>`
 * ---------------------------------------------------------------------------
 * Daha önce burada bilerek `<a>` vardı: gidilecek bir adres varsa doğru etiket
 * odur ve orta tık / yeni sekmede aç davranışları bedava gelir.
 *
 * Onay adımı eklendiği anda o gerekçe TERSİNE DÖNÜYOR. `<a>` hâlâ gerçek bir
 * bağlantı olurdu ve orta tıkla ya da "yeni sekmede aç" ile onay penceresi
 * ATLANABİLİRDİ — yani onay, kullanıcının kolayca çevresinden dolaşabildiği
 * bir süs olurdu. Bu düğme artık bir adrese değil bir SORUYA götürüyor;
 * `<button>` da tam olarak bu.
 *
 * Adres yine yeni sekmede açılıyor (`noopener,noreferrer`): kullanıcı onay
 * verse bile sohbetini kaybetmemeli.
 * ---------------------------------------------------------------------------
 */

interface ProjectsLinkProps {
  /** Gidilecek adres. */
  href: string;
}

export function ProjectsLink({ href }: ProjectsLinkProps) {
  const [isOpen, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  function onayla() {
    setOpen(false);
    /**
     * `noopener` ŞART: onsuz açılan sayfa `window.opener` üzerinden bu sekmeyi
     * başka bir adrese yönlendirebiliyor (sekme ele geçirme).
     */
    window.open(href, "_blank", "noopener,noreferrer");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Diğer projelerim"
        aria-label="Diğer projelerim"
        aria-haspopup="dialog"
        className="flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:min-h-0 sm:min-w-0"
      >
        <ExternalLink className="size-4 shrink-0" aria-hidden />
        <span className="hidden xl:inline">Diğer projelerim</span>
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        // Dış tıklamada kapanır; hedefin dialog'un KENDİSİ olduğu kontrol
        // ediliyor, aksi halde metne her tıklayışta pencere kapanırdı.
        onClick={(event) => {
          if (event.target === dialogRef.current) setOpen(false);
        }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-[2px]"
      >
        {isOpen ? (
          <div className="flex flex-col gap-4 p-5">
            <h2 className="text-sm font-semibold">Siteden ayrılıyorsun</h2>

            <div className="flex flex-col gap-2">
              <p className="text-[13px] leading-relaxed text-muted">
                Bu bağlantı BioMatch&apos;in dışına, geliştiricinin diğer
                projelerinin durduğu siteye gidiyor:
              </p>

              {/*
                ADRES AÇIKÇA GÖSTERİLİYOR. Onay penceresinin işi "emin misin"
                diye sormak değil, NEREYE gidildiğini söylemek; adresi
                gizleyen bir onay, onay değil bir engeldir.
              */}
              <p className="rounded-lg bg-surface-muted px-3 py-2 font-mono text-[12px] break-all">
                {href}
              </p>

              <p className="text-[13px] leading-relaxed text-muted">
                Yeni sekmede açılır; sohbetin burada kalır.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-10 rounded-lg border border-border px-4 text-xs font-medium transition-colors hover:bg-surface-muted"
              >
                Vazgeç
              </button>

              <button
                type="button"
                onClick={onayla}
                className="min-h-10 rounded-lg bg-brand px-4 text-xs font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                Devam et
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
