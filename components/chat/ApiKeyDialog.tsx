"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { ExternalLink, KeyRound, ShieldAlert, Trash2 } from "lucide-react";

import { looksLikeApiKey } from "@/lib/chat/api-key";
import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * Kendi API anahtarını girme paneli
 * ---------------------------------------------------------------------------
 * Anahtar YALNIZCA tarayıcıda, `localStorage` içinde durur. Sunucu onu
 * saklamıyor (bkz. lib/chat/api-key.ts), dolayısıyla kalıcılığın tek yeri
 * burası — aksi halde kullanıcı her sekmede yeniden yapıştırırdı.
 *
 * Bunun bedeli açıkça söylenmeli: `localStorage` XSS durumunda okunabilir.
 * Panelde bu uyarı var; gizlemek, kullanıcı adına riski kabul etmek olurdu.
 * ---------------------------------------------------------------------------
 */

/** `localStorage` anahtarı. */
const STORAGE_KEY = "biomatch.anthropic-api-key";

/**
 * Anahtar bir React state'i değil, HARİCİ bir deponun (localStorage) içeriği.
 *
 * Bu yüzden `useState` + `useEffect` yerine `useSyncExternalStore`
 * kullanılıyor. İki şeyi birden çözüyor:
 *
 *   1. Hydration: sunucu anlık görüntüsü daima `null`, çünkü `localStorage`
 *      sunucuda yok. İlk render iki tarafta da aynı çıkıyor.
 *   2. Sekmeler arası senkronizasyon: kullanıcı başka sekmede anahtarı
 *      değiştirirse `storage` olayı buraya düşüyor.
 */
const listeners = new Set<() => void>();

/** Okunan değer; `undefined` "henüz okunmadı" demektir. */
let snapshot: string | null | undefined;

function readStoredApiKey(): string | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored && looksLikeApiKey(stored) ? stored : null;
  } catch {
    // Gizli sekmede ya da depolama kapalıyken erişim hata fırlatabilir.
    return null;
  }
}

function notify(): void {
  snapshot = undefined;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // `storage` yalnızca DİĞER sekmelerde tetiklenir; kendi yazmalarımız
  // `notify` ile duyurulur.
  window.addEventListener("storage", notify);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", notify);
  };
}

function getSnapshot(): string | null {
  if (snapshot === undefined) snapshot = readStoredApiKey();
  return snapshot;
}

/** Sunucuda depo yok; ilk render'ın iki tarafta da aynı olması için sabit. */
function getServerSnapshot(): null {
  return null;
}

/** Anahtarı okur ve yazar. Yazma tüm aboneleri uyandırır. */
export function useApiKey(): [string | null, (key: string | null) => void] {
  const apiKey = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setApiKey = (key: string | null) => {
    try {
      if (key) window.localStorage.setItem(STORAGE_KEY, key);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Yazılamıyorsa anahtar bu turda yine de kullanılır; sohbet çalışır.
    }
    notify();
  };

  return [apiKey, setApiKey];
}

/** Anahtarın son 4 hanesi dışını gizler: sk-ant-…AbCd */
function maskKey(key: string): string {
  return `sk-ant-…${key.slice(-4)}`;
}

interface ApiKeyDialogProps {
  apiKey: string | null;
  onChange: (key: string | null) => void;
}

export function ApiKeyDialog({ apiKey, onChange }: ApiKeyDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Panel açıldığında girişe odaklan; Escape kapatsın.
  useEffect(() => {
    if (!isOpen) return;

    inputRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  function handleSave() {
    const trimmed = draft.trim();

    if (!looksLikeApiKey(trimmed)) {
      setError("Anahtar `sk-ant-` ile başlamalı. Panelden kopyaladığından emin ol.");
      return;
    }

    onChange(trimmed);
    setDraft("");
    setError(null);
    setIsOpen(false);
  }

  function handleClear() {
    onChange(null);
    setDraft("");
    setError(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
          apiKey
            ? "border-brand/40 bg-brand/10 text-brand"
            : "border-border bg-surface text-muted hover:border-brand hover:text-brand",
        )}
      >
        <KeyRound className="size-3.5" aria-hidden />
        {apiKey ? maskKey(apiKey) : "API anahtarı"}
      </button>

      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          // Arka plana tıklamak kapatır; panelin kendisi tıklamayı yutar.
          onClick={() => setIsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${inputId}-title`}
            onClick={(event) => event.stopPropagation()}
            className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xl"
          >
            <div className="flex flex-col gap-1">
              <h2 id={`${inputId}-title`} className="text-sm font-semibold">
                Kendi API anahtarınla kullan
              </h2>
              <p className="text-xs text-muted">
                Kendi Anthropic anahtarını girersen sorular senin kotandan
                düşer ve daha yüksek istek sınırı alırsın.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={inputId} className="text-xs font-medium">
                Anthropic API anahtarı
              </label>
              <input
                id={inputId}
                ref={inputRef}
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleSave();
                }}
                placeholder="sk-ant-..."
                className="rounded-lg border border-border bg-bg px-3 py-2 font-mono text-xs outline-none focus:border-brand"
              />
              {error ? (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {error}
                </p>
              ) : null}

              <a
                href="https://console.anthropic.com/settings/keys"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex w-fit items-center gap-1 text-xs text-muted underline-offset-2 hover:text-brand hover:underline"
              >
                Anahtarı Anthropic Console&apos;dan al
                <ExternalLink className="size-3" aria-hidden />
              </a>
            </div>

            {/*
              Depolama riskini gizlemek, kullanıcı adına karar vermek olurdu.
              Anahtar onun; nerede durduğunu bilmeli.
            */}
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
              <ShieldAlert
                className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <p className="text-[11px] leading-relaxed text-muted">
                Anahtar yalnızca bu tarayıcıda (<code>localStorage</code>)
                saklanır, sunucuya kaydedilmez. Ortak kullanılan bir bilgisayarda
                işin bitince temizle.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              {apiKey ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-red-500/40 hover:text-red-600"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  Anahtarı sil
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:border-brand hover:text-brand"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={draft.trim().length === 0}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-brand-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  Kaydet
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
