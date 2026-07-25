"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { ArrowUp } from "lucide-react";

import { cn } from "@/lib/utils";

interface ChatInputProps {
  /** Asistan yanıt üretirken true; gönderim kilitlenir. */
  isPending: boolean;
  onSend: (message: string) => void;
}

/** Textarea'nın büyüyebileceği azami yükseklik (piksel). */
const MAX_HEIGHT_PX = 160;

/**
 * Sohbet giriş alanı.
 *
 * Metin durumunu bilerek kendi içinde tutar: her tuş vuruşunda üst bileşeni
 * yeniden çizmek, mesaj listesi uzadıkça pahalıya mal olurdu. Dışarıya sadece
 * tamamlanmış mesaj `onSend` ile bildirilir.
 *
 * Klavye: Enter gönderir, Shift+Enter alt satıra geçer.
 */
export function ChatInput({ isPending, onSend }: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /**
   * Textarea'yı içeriğe göre büyüt/küçült.
   * `useLayoutEffect` kullanılır: yükseklik boyama öncesi ayarlanmazsa
   * kullanıcı bir kare boyunca zıplama görür.
   */
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Önce sıfırla, yoksa scrollHeight küçülmeyi asla raporlamaz.
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [value]);

  const canSend = value.trim().length > 0 && !isPending;

  function submit() {
    if (!canSend) return;

    onSend(value.trim());
    setValue("");
    // Gönderdikten sonra odağı koru; kullanıcı ardışık yazabilsin.
    textareaRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Shift+Enter alt satır; IME ile yazarken (Türkçe/Japonca girdi) araya girme.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex items-end gap-2 rounded-2xl border border-border bg-surface p-2 shadow-sm focus-within:border-brand"
    >
      <label htmlFor="chat-input" className="sr-only">
        Mesajınız
      </label>

      <textarea
        id="chat-input"
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ne almak istiyorsun? Örn: 1500 TL altı oyuncu mouse"
        className={cn(
          "scrollbar-thin max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5",
          "text-sm leading-relaxed placeholder:text-muted focus:outline-none",
        )}
      />

      <button
        type="submit"
        disabled={!canSend}
        aria-label="Gönder"
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors",
          "bg-brand text-brand-foreground hover:bg-brand-hover",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted",
        )}
      >
        <ArrowUp className="size-4" aria-hidden />
      </button>
    </form>
  );
}
