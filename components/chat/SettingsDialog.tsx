"use client";

import { useEffect, useRef, useState } from "react";

import { LogOut, X } from "lucide-react";

import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import { TIER_LIMITS } from "@/lib/chat/tier";
import { cn } from "@/lib/utils";

import type { AuthUser } from "./AuthButton";

/**
 * ---------------------------------------------------------------------------
 * Ayarlar penceresi
 * ---------------------------------------------------------------------------
 * `<dialog>` kullanılıyor, elle kurulmuş bir katman değil. Tarayıcı bedavaya
 * veriyor: odak tuzağı, Esc ile kapanma, arka planın erişilebilirlik ağacından
 * düşmesi. Elle yazılan katmanlarda bu üçü genelde eksik kalıyor.
 *
 * İçerik bilerek KISA: hesap, tema ve verinin ne kadar saklandığı. Ayar
 * penceresi bir çöp çekmecesi değil; buraya konan her satır, kullanıcının
 * aradığını bulmasını zorlaştırır.
 * ---------------------------------------------------------------------------
 */

interface SettingsDialogProps {
  user: AuthUser | null;
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsDialog({ user, isOpen, onClose }: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isConfirmingSignOut, setConfirmingSignOut] = useState(false);

  /** Açılış/kapanış `showModal()` ile sürülüyor; `open` niteliği odak tuzağı kurmuyor. */
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  /**
   * Kapanış TEK yerden geçiyor: `<dialog>`'un `close` olayı hem Esc'te hem
   * `close()` çağrısında tetikleniyor. Onay adımını burada sıfırlamak,
   * "açık mı" durumunu izleyen bir efekte göre hem daha az iş hem de tek
   * doğru an — yarım kalmış bir soru pencere yeniden açılınca karşılamıyor.
   */
  const handleClose = () => {
    setConfirmingSignOut(false);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      /**
       * Dış tıklama ile kapanma: `<dialog>` tıklamayı kendi kutusunda da
       * yakaladığı için hedefin dialog'un KENDİSİ olduğu kontrol ediliyor —
       * aksi halde içeriğe her tıklayışta pencere kapanırdı.
       */
      onClick={(event) => {
        if (event.target === dialogRef.current) handleClose();
      }}
      className={cn(
        "m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0",
        "text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-[2px]",
      )}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Ayarlar</h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Kapat"
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-col gap-4 p-4">
        {/* --- Hesap --- */}
        <section className="flex flex-col gap-1.5">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Hesap
          </h3>

          {user ? (
            <p className="text-sm">{user.name}</p>
          ) : (
            <p className="text-sm text-muted">
              Misafir olarak geziyorsun. Giriş yaparsan sohbetlerin kaydedilir
              ve günde {TIER_LIMITS.member.searches} arama hakkın olur.
            </p>
          )}
        </section>

        {/* --- Görünüm --- */}
        <section className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Görünüm
            </h3>
            <p className="text-sm">Tema</p>
          </div>

          <ThemeToggle className="rounded-lg border border-border p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground" />
        </section>

        {/* --- Veri --- */}
        <section className="flex flex-col gap-1.5">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Veriler
          </h3>
          <p className="text-xs leading-relaxed text-muted">
            Sohbetler {CHAT_RETENTION_DAYS} gün sonra otomatik silinir. Geçici
            sohbetler geçmiş listende görünmez ama sunucuda aynı süre boyunca
            saklanır.
          </p>
        </section>

        {/* --- Çıkış --- */}
        {user ? (
          <section className="border-t border-border pt-4">
            {isConfirmingSignOut ? (
              /*
                Onay AYNI YERDE açılıyor, ikinci bir pencere açılmıyor.
                Üst üste iki modal hem odak yönetimini karıştırır hem de
                kullanıcıya "ne oluyor" dedirtir.
              */
              <div className="flex flex-col gap-3">
                <p className="text-sm">
                  Çıkmak istediğine emin misin? Sohbetlerin kaybolmaz, tekrar
                  giriş yaptığında yerinde olur.
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingSignOut(false)}
                    className="flex-1 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-surface-muted"
                  >
                    Vazgeç
                  </button>

                  {/*
                    Çıkış bir FORM: POST ile gider. Bağlantı olsaydı önden
                    getirme ya da sayfadaki bir görsel isteği kullanıcıyı
                    oturumdan atabilirdi.
                  */}
                  <form action="/auth/signout" method="post" className="flex-1">
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-red-500/90 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-500"
                    >
                      Çıkış yap
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingSignOut(true)}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-500 transition-colors hover:bg-red-500/10"
              >
                <LogOut className="size-4" aria-hidden />
                Çıkış yap
              </button>
            )}
          </section>
        ) : null}
      </div>
    </dialog>
  );
}
