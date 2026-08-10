"use client";

import { useEffect, useRef, useState } from "react";

import { MessageSquarePlus, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * Geri bildirim
 * ---------------------------------------------------------------------------
 * Sağ altta sabit bir düğme; tıklayınca küçük bir pencere açılıyor.
 *
 * YALNIZCA GİRİŞ YAPMIŞ kullanıcıya gösteriliyor. Sebebi ürün kararı değil,
 * teknik zorunluluk: misafirin gönderdiği bir metne dönülemez ve günlük sınırı
 * ancak IP'ye dayanabilirdi — CGNAT arkasında bu, bir kişinin bütün bir ağı
 * susturması demek. Sunucu da aynı kapıyı bağımsız uyguluyor
 * (bkz. app/api/feedback/route.ts); buradaki gizleme sadece gösterim.
 *
 * Pencere native `<dialog>`: odak tuzağı, Esc ile kapanma ve arka planın
 * erişilebilirlik ağacından düşmesi tarayıcıdan bedava geliyor. Aynı gerekçe
 * ayarlar penceresinde de geçerli (bkz. SettingsDialog.tsx).
 * ---------------------------------------------------------------------------
 */

/** Sunucudaki `MAX_MESSAGE_CHARS` ile aynı; ikisi de bağımsız uygulanıyor. */
const MAX_CHARS = 1000;

interface FeedbackDialogProps {
  /** Giriş yapılmadıysa bileşen hiç çizilmez. */
  isSignedIn: boolean;
  /** Hangi sohbetteyken yazıldığı — bağlam olarak gönderilir. */
  sessionId: string | null;
  /**
   * Dışarıdan kontrol. Verilirse bileşen kendi yüzen düğmesini ÇİZMEZ ve
   * açılma kararını çağırana bırakır (mobilde tetikleyici kenar çubuğunda).
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; remaining: number }
  | { kind: "error"; message: string };

export function FeedbackDialog({
  isSignedIn,
  sessionId,
  open,
  onOpenChange,
}: FeedbackDialogProps) {
  /**
   * KONTROLLÜ / KONTROLSÜZ İKİ KİP.
   *
   * `open` verilmezse bileşen durumu kendi tutar; verilirse dışarıdan sürülür.
   * Yüzen düğme HER İKİ kipte de çiziliyor ama yalnızca `sm:` ve üstünde —
   * mobilde tetikleyici kenar çubuğunda (bkz. ChatSidebar), yani aynı pencereyi
   * iki farklı yerden açan iki tetikleyici var ve durumun tek olması gerekiyor.
   */
  const [icOpen, setIcOpen] = useState(false);
  const kontrollu = open !== undefined;
  const isOpen = kontrollu ? open : icOpen;

  const setOpen = (deger: boolean) => {
    if (kontrollu) onOpenChange?.(deger);
    else setIcOpen(deger);
  };
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const dialogRef = useRef<HTMLDialogElement>(null);

  /** Açılış/kapanış `showModal()` ile sürülüyor; `open` niteliği odak tuzağı kurmuyor. */
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  if (!isSignedIn) return null;

  /**
   * Kapanış TEK yerden geçiyor: `<dialog>`'un `close` olayı hem Esc'te hem
   * `close()` çağrısında tetikleniyor.
   */
  function handleClose() {
    setOpen(false);
    setStatus({ kind: "idle" });
  }

  async function submit() {
    const text = message.trim();
    if (!text || status.kind === "sending") return;

    setStatus({ kind: "sending" });

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, sessionId }),
      });

      const data = (await response.json().catch(() => null)) as
        | { error?: string; remaining?: number }
        | null;

      if (!response.ok) {
        /**
         * Sunucunun kendi açıklaması gösteriliyor. "HTTP 429" demek, günlük
         * hakkı dolan kullanıcıya ne olduğunu anlatmıyor.
         */
        setStatus({
          kind: "error",
          message: data?.error ?? "Gönderilemedi. Lütfen tekrar deneyin.",
        });
        return;
      }

      setMessage("");
      setStatus({ kind: "sent", remaining: data?.remaining ?? 0 });
    } catch {
      setStatus({
        kind: "error",
        message: "Bağlantı kurulamadı. Lütfen tekrar deneyin.",
      });
    }
  }

  const remaining = MAX_CHARS - message.length;
  const canSend = message.trim().length > 0 && status.kind !== "sending";

  return (
    <>
      {/*
        Sabit düğme sağ ALT köşede. Sohbet giriş alanının üstünde durmasın diye
        `bottom` değeri yüksek: alt bar mobilde ekranın dibinde ve ikisi üst
        üste binseydi kullanıcı yazarken düğmeye basardı.
      */}
      {/*
        YÜZEN DÜĞME YALNIZCA MASAÜSTÜNDE (`hidden sm:flex`) ve yalnızca
        kontrolsüz kipte.

        Mobilde kaldırıldı: 44 piksellik daire, giriş kutusunun ve sağa hizalı
        son kullanıcı mesajının üstüne biniyordu (ölçüldü — düğme ekranın
        altından 96 px yukarıda, giriş kutusu ise 30-100 px aralığında).
        Küçük bir ekranda sohbetin en canlı köşesini kapatan kalıcı bir katman,
        yerini kenar çubuğundaki bir satıra bıraktı.
      */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Geri bildirim gönder"
        title="Geri bildirim gönder"
        className={cn(
          "border-border bg-surface text-muted fixed bottom-6 right-6 z-40 hidden size-11 items-center justify-center rounded-full border shadow-lg sm:flex",
          "hover:border-brand/50 hover:text-brand transition-all duration-200 hover:scale-105 active:scale-95",
        )}
      >
        <MessageSquarePlus className="size-5" aria-hidden />
      </button>

      <dialog
        ref={dialogRef}
        onClose={handleClose}
        /**
         * Dış tıklamayla kapanma: `<dialog>` tıklamayı kendi kutusunda da
         * yakaladığı için hedefin dialog'un KENDİSİ olduğu kontrol ediliyor —
         * aksi halde içeriğe her tıklayışta pencere kapanırdı.
         */
        onClick={(event) => {
          if (event.target === dialogRef.current) handleClose();
        }}
        className={cn(
          "border-border bg-surface m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border p-0",
          "text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-[2px]",
        )}
      >
        <div className="border-border flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Geri bildirim gönder</h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Kapat"
            className="text-muted hover:bg-surface-muted hover:text-foreground rounded-lg p-1.5 transition-colors"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-4">
          <p className="text-muted text-xs leading-relaxed">
            Ne iyi çalışıyor, ne çalışmıyor? Yanlış ürün önerisi, kırık bir
            ekran ya da eksik bulduğun bir şey — hepsi işimize yarar.
          </p>

          {status.kind === "sent" ? (
            <div className="border-brand/40 bg-brand/5 flex flex-col gap-2 rounded-xl border px-4 py-3">
              <p className="text-sm">Teşekkürler, geri bildirimin kaydedildi.</p>
              <p className="text-muted text-xs">
                {status.remaining > 0
                  ? `Bugün ${status.remaining} hakkın daha var.`
                  : "Bugünlük hakkın doldu; yarın tekrar yazabilirsin."}
              </p>

              <button
                type="button"
                onClick={handleClose}
                className="border-border hover:bg-surface-muted mt-1 w-full rounded-lg border px-3 py-2 text-sm font-medium transition-colors"
              >
                Kapat
              </button>
            </div>
          ) : (
            <>
              <label htmlFor="feedback-message" className="sr-only">
                Geri bildiriminiz
              </label>

              <textarea
                id="feedback-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={MAX_CHARS}
                rows={5}
                placeholder="BioMatch'i nasıl iyileştirebiliriz?"
                /** Yazılan metin oturum kayıtlarına girmez (bkz. Analytics.tsx). */
                data-clarity-mask="true"
                className={cn(
                  "scrollbar-thin border-border bg-background placeholder:text-muted w-full resize-none rounded-xl border px-3 py-2.5",
                  "focus:border-brand/50 text-sm leading-relaxed focus:outline-none",
                )}
              />

              {status.kind === "error" ? (
                <p role="alert" className="text-xs leading-relaxed text-red-500">
                  {status.message}
                </p>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <span
                  className={cn(
                    "text-[11px] tabular-nums",
                    remaining <= 50 ? "text-muted" : "text-transparent",
                  )}
                >
                  {message.length} / {MAX_CHARS}
                </span>

                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!canSend}
                  className={cn(
                    "bg-brand text-brand-foreground hover:bg-brand-hover rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                    "disabled:bg-surface-muted disabled:text-muted disabled:cursor-not-allowed",
                  )}
                >
                  {status.kind === "sending" ? "Gönderiliyor…" : "Gönder"}
                </button>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
