"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { ArrowUp } from "lucide-react";

import { cn } from "@/lib/utils";

interface ChatInputProps {
  /** Asistan yanıt üretirken true; gönderim kilitlenir. */
  isPending: boolean;
  /**
   * Tek mesajın azami karakter sayısı — kullanıcının katmanına bağlı
   * (bkz. lib/chat/tier.ts).
   */
  maxLength: number;
  /** Hak dolduğunda true; alan tamamen kapanır. */
  disabled?: boolean;
  onSend: (message: string) => void;
}

/** Textarea'nın büyüyebileceği azami yükseklik (piksel). */
const MAX_HEIGHT_PX = 160;

/**
 * Sayaç, sınıra bu kadar kalınca görünür.
 *
 * Sürekli göstermek gereksiz bir gürültü: kimse 200 karakterin 40'ıncısında
 * kaç hakkı kaldığını merak etmiyor. Sonuna yaklaşınca ise sınıra tosladığında
 * "tuşum mu bozuldu" dedirtmemek için görünmesi şart.
 */
const COUNTER_VISIBLE_WITHIN = 40;

/**
 * Sohbet giriş alanı.
 *
 * Metin durumunu bilerek kendi içinde tutar: her tuş vuruşunda üst bileşeni
 * yeniden çizmek, mesaj listesi uzadıkça pahalıya mal olurdu. Dışarıya sadece
 * tamamlanmış mesaj `onSend` ile bildirilir.
 *
 * Klavye: Enter gönderir, Shift+Enter alt satıra geçer.
 */
export function ChatInput({
  isPending,
  maxLength,
  disabled = false,
  onSend,
}: ChatInputProps) {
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

  const canSend = value.trim().length > 0 && !isPending && !disabled;
  const remaining = maxLength - value.length;
  const showCounter = remaining <= COUNTER_VISIBLE_WITHIN;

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
      className={cn(
        "flex items-end gap-2 rounded-2xl border border-border p-2 shadow-sm",
        disabled
          ? "bg-surface-muted opacity-60"
          : "bg-surface focus-within:border-brand",
      )}
    >
      <label htmlFor="chat-input" className="sr-only">
        Mesajınız
      </label>

      <div className="flex min-w-0 flex-1 flex-col">
        <textarea
          id="chat-input"
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled}
          /**
           * Tarayıcı sınırı: yapıştırmayı da keser. Yine de tek savunma
           * DEĞİL — sunucu aynı sınırı bağımsız uyguluyor
           * (bkz. app/api/chat/route.ts, `requestSchema`).
           */
          maxLength={maxLength}
          /** Yazılan metin oturum kayıtlarına girmez (bkz. Analytics.tsx). */
          data-clarity-mask="true"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            disabled
              ? "Hakkın doldu"
              : "Ne almak istiyorsun? Örn: 1500 TL altı oyuncu mouse"
          }
          className={cn(
            "scrollbar-thin max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5",
            "text-sm leading-relaxed placeholder:text-muted focus:outline-none",
            "disabled:cursor-not-allowed",
          )}
        />

        {showCounter && !disabled ? (
          <span
            /**
             * `aria-live` YOK: her tuş vuruşunda ekran okuyucuyu kesmek,
             * yazmayı imkânsız hâle getirirdi. Sınıra dayanıldığında
             * kullanıcı zaten yazamadığını hissediyor.
             */
            className={cn(
              "px-2 pb-0.5 text-right text-[11px] tabular-nums",
              remaining <= 0 ? "text-red-500" : "text-muted",
            )}
          >
            {value.length} / {maxLength}
          </span>
        ) : null}
      </div>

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
