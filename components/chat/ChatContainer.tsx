"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AlertTriangle, Lock, PanelLeft, RotateCcw, Sparkles } from "lucide-react";

import { AuthButton, type AuthUser } from "./AuthButton";
import { ChatSidebar } from "./ChatSidebar";
import { useGuestMode } from "./useGuestMode";
import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";
import { useSessionHistory } from "./useSessionHistory";
import { WelcomeGate } from "./WelcomeGate";

import { TIER_LIMITS } from "@/lib/chat/tier";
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
  /** Giriş yapmış kullanıcı; anonim kullanımda null. */
  user: AuthUser | null;
  /**
   * Açılış ekranı (misafir / giriş çatalı) gösterilsin mi?
   *
   * Gömülü sürümde KAPALI: `/embed` üçüncü taraf sitelerde iframe içinde
   * çalışıyor ve orada giriş düğmesi göstermek, kullanıcıya hangi siteye
   * giriş yaptığını bilmeden tıklatmak olurdu (bkz. app/embed/page.tsx).
   */
  showGate?: boolean;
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
  user,
  showGate = true,
  className,
}: ChatContainerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [stage, setStage] = useState<ConversationStage>("GREETING");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Hak doldu; yazma alanı kapalı. Sunucu her yanıtta bildiriyor
   * (bkz. types/chat.ts, `locked`).
   */
  const [isLocked, setLocked] = useState(false);
  const { isGuestAccepted, accept: acceptGuest } = useGuestMode();
  const signInFromLock = useGoogleSignIn();

  /**
   * Karakter sınırı katmandan geliyor. Burada hesaplanması bir GÖSTERİM
   * kolaylığı; bağlayıcı olan sunucudaki aynı hesap.
   */
  const maxChars = user
    ? TIER_LIMITS.member.maxMessageChars
    : TIER_LIMITS.guest.maxMessageChars;

  /** Önceki sohbetler — giriş yapılmışsa hesaptan, değilse hiç. */
  const { sessions, refresh, remember } = useSessionHistory(user !== null);
  const [isSidebarOpen, setSidebarOpen] = useState(false);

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
          /**
           * Sunucunun kendi açıklaması varsa O gösterilir. "HTTP 400" demek,
           * mesajı çok uzun olduğu için reddedilen kullanıcıya neyi
           * düzelteceğini söylemiyor.
           */
          const detail = (await response
            .json()
            .catch(() => null)) as { error?: string } | null;

          throw new Error(
            detail?.error ??
              `Asistana ulaşılamadı (HTTP ${response.status}). Lütfen tekrar deneyin.`,
          );
        }

        const data = (await response.json()) as ChatResponseBody;

        setSessionId(data.sessionId);
        setStage(data.stage);
        setMessages((previous) => [...previous, data.message]);
        /**
         * Kilit yalnızca AÇILIR, kapanmaz. Sunucu kilidi bir kez bildirdiyse
         * hak bitmiştir; sonraki bir yanıtın alanı bilgi vermemesi (örneğin
         * eski bir sohbet açıldığında) onu geri açmamalı.
         */
        if (data.locked) setLocked(true);

        /**
         * Oturumu geçmişe kaydet ve listeyi tazele.
         *
         * Her turda çağrılır çünkü başlık İLK kullanıcı mesajından türetiliyor
         * ve "az önce" damgası her turda değişiyor. `remember` aynı kimliği
         * tekrar yazmıyor.
         */
        remember(data.sessionId);
        void refresh();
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
    [sessionId, remember, refresh],
  );

  /** Kullanıcı mesajını optimistik olarak ekler, ardından yanıt ister. */
  const handleSend = useCallback(
    (text: string) => {
      if (isPending || isLocked) return;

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
    [isPending, isLocked, requestReply],
  );

  const handleRetry = useCallback(() => {
    const text = lastMessageRef.current;
    if (!text || isPending) return;

    void requestReply(text);
  }, [isPending, requestReply]);

  /** Geçmişten bir sohbeti açar. */
  const handleSelectSession = useCallback(
    async (id: string) => {
      if (id === sessionId) {
        setSidebarOpen(false);
        return;
      }

      // Uçuştaki istek varsa iptal et; eski sohbete yeni yanıt düşmesin.
      abortRef.current?.abort();
      setError(null);
      setSidebarOpen(false);

      try {
        const response = await fetch(`/api/sessions/${id}`);
        if (!response.ok) throw new Error("Sohbet açılamadı.");

        const data = (await response.json()) as {
          stage: ConversationStage;
          messages: ChatMessage[];
        };

        setSessionId(id);
        setStage(data.stage);
        /**
         * Karşılama mesajı YALNIZCA döküm boşsa gösterilir. Eski bir sohbetin
         * başına "Merhaba! Ben BioMatch..." koymak, kullanıcıyı sohbetin
         * baştan başladığı yanılgısına düşürürdü.
         */
        setMessages(data.messages.length > 0 ? data.messages : initialMessages);
      } catch {
        setError("Sohbet açılamadı. Lütfen tekrar deneyin.");
      }
    },
    [initialMessages, sessionId],
  );

  /** Sıfırdan yeni bir sohbet. */
  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();

    setSessionId(null);
    setStage("GREETING");
    setMessages(initialMessages);
    setError(null);
    setSidebarOpen(false);
    lastMessageRef.current = null;
    /**
     * `isLocked` BİLEREK sıfırlanmıyor. Hak kişiye ait, sohbete değil; yeni
     * sohbet açmak onu tazeleseydi kilit tek tıkla aşılabilen bir süs olurdu.
     * (Sunucu zaten reddederdi — ama kullanıcıya boşuna umut vermenin âlemi
     * yok.)
     */
  }, [initialMessages]);

  // Hızlı yanıtlar yalnızca son asistan mesajında ve bekleme yokken anlamlıdır.
  const lastMessage = messages.at(-1);
  const quickReplies =
    !isPending && !isLocked && lastMessage?.role === "ASSISTANT"
      ? (lastMessage.quickReplies ?? [])
      : [];

  /**
   * Açılış ekranı yalnızca giriş YAPMAMIŞ ve henüz seçim yapmamış kullanıcıya.
   * Giriş yapılmışsa seçim zaten yapılmış demektir.
   */
  const showWelcomeGate = showGate && !user && !isGuestAccepted;

  if (showWelcomeGate) {
    return <WelcomeGate onContinueAsGuest={acceptGuest} />;
  }

  return (
    <div className={cn("flex h-dvh", className)}>
      <ChatSidebar
        sessions={sessions}
        activeId={sessionId}
        isSignedIn={user !== null}
        isOpen={isSidebarOpen}
        onSelect={(id) => void handleSelectSession(id)}
        onNew={handleNewChat}
        onClose={() => setSidebarOpen(false)}
      />

      {/* `min-w-0`: uzun ürün adları esnek sütunu taşırmasın. */}
      <div className="flex min-w-0 flex-1 flex-col">
      {/* --- Başlık --- */}
      <header className="flex items-center justify-between gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="flex items-center gap-2.5">
          {/* Kenar çubuğu masaüstünde hep açık; bu düğme yalnızca mobilde. */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Önceki sohbetler"
            className="-ml-1 rounded-lg p-2 text-muted transition-colors hover:bg-background md:hidden"
          >
            <PanelLeft className="size-4" aria-hidden />
          </button>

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

        <div className="flex items-center gap-3">
          <StageProgress current={stage} />
          <AuthButton user={user} />
        </div>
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
          /**
           * Oturum kayıtlarında sohbet metni MASKELENİR (bkz.
           * components/analytics/Analytics.tsx). Kullanıcı buraya ne aradığını
           * yazıyor; o metnin üçüncü bir tarafa gitmesi için hiçbir sebep yok.
           * Öznitelik analitik kapalıyken de zararsız — kimse okumuyor.
           */
          data-clarity-mask="true"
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
          {/*
            Kilit paneli giriş alanının ÜSTÜNDE: kullanıcı önce neden
            yazamadığını, sonra yazamadığı alanı görüyor. Tersi sıralamada
            kapalı bir kutuyla karşılaşıp sebebini aramak zorunda kalırdı.
          */}
          {isLocked ? (
            <div
              role="status"
              className="mb-3 flex flex-col gap-3 rounded-xl border border-brand/40 bg-brand/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <Lock
                  className="mt-0.5 size-4 shrink-0 text-brand"
                  aria-hidden
                />
                <p className="text-sm leading-relaxed">
                  {user
                    ? "Bugünlük arama hakkınız doldu. Yarın tekrar uğrayabilirsiniz."
                    : "Daha fazla hakkınız bulunmamaktadır. Daha fazla ürüne bakmak için Google ile giriş yapınız."}
                </p>
              </div>

              {!user && IS_AUTH_CONFIGURED ? (
                <button
                  type="button"
                  onClick={signInFromLock.signIn}
                  disabled={signInFromLock.isPending}
                  className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-medium text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
                >
                  {signInFromLock.isPending
                    ? "Yönlendiriliyor…"
                    : "Google ile Giriş Yap"}
                </button>
              ) : null}
            </div>
          ) : null}

          <ChatInput
            isPending={isPending}
            maxLength={maxChars}
            disabled={isLocked}
            onSend={handleSend}
          />
          {/*
            Sorumluluk notu iki ayrı şeyi söylüyor ve ikisi de gerekli:

              1. FİYAT — kaynaktan çekiliyor, anlık olmayabilir.
              2. ASİSTAN — yapay zeka üretimi; ürün seçimi ve gerekçeler
                 hatalı olabilir.

            İkincisi olmadan kullanıcı, asistanın ürün hakkında söylediklerini
            doğrulanmış bilgi sanıyor. Oysa seçimi ve gerekçeyi bir dil modeli
            yazıyor — yanılabilir.
          */}
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
            Yapay zeka destekli bir asistandır; ürün önerileri ve açıklamaları
            hatalı olabilir. Fiyatlar pazaryerlerinden alınır ve değişebilir.
            Satın almadan önce ürün sayfasını kontrol edin.
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}
