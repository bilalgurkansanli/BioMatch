"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AlertTriangle, RotateCcw, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import type {
  ChatMessage,
  ChatRequestBody,
  ChatResponseBody,
  ConversationStage,
} from "@/types/chat";

import { ChatInput } from "./ChatInput";
import { MessageBubble } from "./MessageBubble";
import { QuickReplies } from "./QuickReplies";
import { StageProgress } from "./StageProgress";
import { TypingIndicator } from "./TypingIndicator";

interface ChatContainerProps {
  /**
   * Sunucuda üretilen açılış mesajı. Server Component'ten prop olarak gelir;
   * böylece kullanıcı JavaScript yüklenmeden önce de karşılama metnini görür.
   */
  initialMessages: ChatMessage[];
  className?: string;
}

/** Optimistik kullanıcı mesajları için yerel kimlik. Sunucu kimliğiyle karışmaz. */
function createLocalId(): string {
  // randomUUID yalnızca güvenli bağlamlarda (https / localhost) vardır.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `local-${crypto.randomUUID()}`;
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Sohbet arayüzünün orkestrasyon katmanı.
 *
 * Tüm etkileşimli durum burada toplanır (mesajlar, oturum kimliği, aşama,
 * bekleme ve hata durumu); alt bileşenlerin hepsi saf sunum bileşenidir.
 * Bu ayrım sayesinde tarayıcıya giden Client Component sınırı tek bir yerde
 * kalır, sayfanın geri kalanı Server Component olarak sunucuda çizilir.
 *
 * Sunucuyla sözleşme: `POST /api/chat` → `ChatResponseBody` (Adım 4).
 */
export function ChatContainer({
  initialMessages,
  className,
}: ChatContainerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [stage, setStage] = useState<ConversationStage>("GREETING");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Hata sonrası "tekrar dene" için son gönderilen metin. */
  const lastMessageRef = useRef<string | null>(null);

  /** Yeni mesaj geldikçe listeyi en alta kaydır. */
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    container.scrollTo({
      top: container.scrollHeight,
      // Kullanıcı hareket azaltma tercihini açtıysa ani kaydır.
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [messages, isPending]);

  /** Bileşen sökülürse uçuştaki isteği iptal et (state güncelleme sızıntısı olmasın). */
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  /**
   * Sunucudan yanıt ister. Kullanıcı mesajını listeye EKLEMEZ — bu ayrım
   * sayesinde "tekrar dene" aynı mesajı ikinci kez balon olarak çizmez.
   */
  const requestReply = useCallback(
    async (text: string) => {
      setError(null);
      setIsPending(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            message: text,
          } satisfies ChatRequestBody),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(
            `Asistana ulaşılamadı (HTTP ${response.status}). Lütfen tekrar deneyin.`,
          );
        }

        const data = (await response.json()) as ChatResponseBody;

        setSessionId(data.sessionId);
        setStage(data.stage);
        setMessages((previous) => [...previous, data.message]);
      } catch (cause) {
        // İptal edilen istek hata değildir; sessizce çık.
        if (cause instanceof DOMException && cause.name === "AbortError") {
          return;
        }

        setError(
          cause instanceof Error
            ? cause.message
            : "Beklenmeyen bir hata oluştu.",
        );
      } finally {
        setIsPending(false);
      }
    },
    [sessionId],
  );

  /** Kullanıcı mesajını optimistik olarak ekler, ardından yanıt ister. */
  const handleSend = useCallback(
    (text: string) => {
      if (isPending) return;

      const userMessage: ChatMessage = {
        id: createLocalId(),
        role: "USER",
        content: text,
        createdAt: new Date().toISOString(),
      };

      setMessages((previous) => [...previous, userMessage]);
      lastMessageRef.current = text;

      void requestReply(text);
    },
    [isPending, requestReply],
  );

  const handleRetry = useCallback(() => {
    const text = lastMessageRef.current;
    if (!text || isPending) return;

    void requestReply(text);
  }, [isPending, requestReply]);

  // Hızlı yanıtlar yalnızca son asistan mesajında ve bekleme yokken anlamlıdır.
  const lastMessage = messages.at(-1);
  const quickReplies =
    !isPending && lastMessage?.role === "ASSISTANT"
      ? (lastMessage.quickReplies ?? [])
      : [];

  return (
    <div className={cn("flex h-dvh flex-col", className)}>
      {/* --- Başlık --- */}
      <header className="flex items-center justify-between gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 items-center justify-center rounded-xl bg-brand text-brand-foreground"
            aria-hidden
          >
            <Sparkles className="size-4" />
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">BioMatch</span>
            <span className="text-[11px] text-muted">
              Alışveriş asistanın
            </span>
          </div>
        </div>

        <StageProgress current={stage} />
      </header>

      {/* --- Mesaj akışı --- */}
      <div
        ref={scrollRef}
        className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6"
      >
        <div
          className="mx-auto flex w-full max-w-3xl flex-col gap-5"
          // Ekran okuyucular yeni mesajları duyursun; ama her karakteri değil.
          role="log"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {isPending ? <TypingIndicator /> : null}

          {quickReplies.length > 0 ? (
            <QuickReplies
              options={quickReplies}
              disabled={isPending}
              onSelect={handleSend}
            />
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-red-500"
                aria-hidden
              />
              <div className="flex flex-1 flex-col gap-2">
                <p className="text-red-700 dark:text-red-300">{error}</p>
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={isPending}
                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  Tekrar dene
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* --- Giriş alanı --- */}
      <div className="border-t border-border bg-surface/80 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <ChatInput isPending={isPending} onSend={handleSend} />
          <p className="mt-2 text-center text-[11px] text-muted">
            Fiyatlar pazaryerlerinden alınır ve değişebilir. Satın almadan önce
            ürün sayfasını kontrol edin.
          </p>
        </div>
      </div>
    </div>
  );
}
