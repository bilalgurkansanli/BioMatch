"use client";

import { MessageSquare, PanelLeftClose, Plus } from "lucide-react";

import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import type { SessionSummary } from "@/lib/chat/session-store";
import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * Önceki sohbetler
 * ---------------------------------------------------------------------------
 * Liste hesaba bağlı (bkz. useSessionHistory): kullanıcı başka cihazdan giriş
 * yaptığında da aynı sohbetleri görür. Misafirde liste hiç yok; yerine giriş
 * daveti çıkar.
 * ---------------------------------------------------------------------------
 */

interface ChatSidebarProps {
  sessions: SessionSummary[];
  /** Şu an açık olan oturum; listede vurgulanır. */
  activeId: string | null;
  /**
   * Kullanıcı giriş yaptı mı?
   *
   * Misafire geçmiş GÖSTERİLMEZ — açılış ekranında "misafir olarak devam
   * edersen sohbet geçmişin bulunmaz" yazıyor. Listeyi yine de göstermek o
   * cümleyi yalan çıkarırdı.
   */
  isSignedIn: boolean;
  isOpen: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}

/** "3 gün önce" gibi kısa bir zaman metni. */
function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60_000);

  if (minutes < 1) return "az önce";
  if (minutes < 60) return `${minutes} dk önce`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;

  const days = Math.round(hours / 24);
  if (days < 30) return `${days} gün önce`;

  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
  });
}

export function ChatSidebar({
  sessions,
  activeId,
  isSignedIn,
  isOpen,
  onSelect,
  onNew,
  onClose,
}: ChatSidebarProps) {
  return (
    <>
      {/*
        Mobilde kenar çubuğu içeriğin ÜSTÜNE gelir; arkadaki karartma hem
        odağı ayırır hem de dışarı tıklayınca kapanmayı sağlar.
      */}
      {isOpen ? (
        <button
          type="button"
          aria-label="Menüyü kapat"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-border bg-surface",
          "transition-transform duration-200 md:static md:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Önceki sohbetler"
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-3">
          <button
            type="button"
            onClick={onNew}
            className="flex flex-1 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-background"
          >
            <Plus className="size-4" aria-hidden />
            Yeni sohbet
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Menüyü kapat"
            className="rounded-lg p-2 text-muted transition-colors hover:bg-background md:hidden"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        </div>

        <p className="px-4 pt-4 pb-2 text-[11px] font-medium uppercase tracking-wide text-muted">
          Önceki sohbetler
        </p>

        <div className="flex-1 overflow-y-auto px-2 pb-2">
          {!isSignedIn ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Misafir olarak geziyorsun; sohbetlerin kaydedilmiyor. Google ile
              giriş yaparsan konuşmaların burada birikir.
            </p>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Henüz sohbet yok. Bir ürün araman yeterli — sohbetler burada
              görünecek.
            </p>
          ) : (
            <ul className="space-y-1">
              {sessions.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(session.id)}
                    aria-current={session.id === activeId ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors",
                      session.id === activeId
                        ? "bg-background"
                        : "hover:bg-background/60",
                    )}
                  >
                    <MessageSquare
                      className="mt-0.5 size-3.5 shrink-0 text-muted"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">
                        {session.title}
                      </span>
                      <span className="block text-[11px] text-muted">
                        {relativeTime(session.updatedAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/*
          Silinme süresi ÖNCEDEN söylenir. Kullanıcı sohbetini bulamayınca bunu
          bir hata sanmamalı — bulamadığında okumak, kaybetmeden önce okumaktan
          çok daha kötü bir deneyim.
        */}
        <p className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted">
          {isSignedIn
            ? "Sohbetler hesabına kaydedilir; hangi cihazdan girersen gir aynı listeyi görürsün. "
            : "Giriş yaparsan sohbetlerin hesabına kaydedilir. "}
          <strong className="font-medium">
            {CHAT_RETENTION_DAYS} gün sonra otomatik silinir.
          </strong>
        </p>
      </aside>
    </>
  );
}
