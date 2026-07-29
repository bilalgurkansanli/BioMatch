"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  PanelLeft,
  RotateCcw,
  SquarePen,
} from "lucide-react";

import type { AuthUser } from "./AuthButton";
import { ChatSidebar } from "./ChatSidebar";
import { useGuestMode } from "./useGuestMode";
import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";
import { useSessionHistory } from "./useSessionHistory";
import { SettingsDialog } from "./SettingsDialog";
import { useSidebarCollapsed } from "./useSidebarCollapsed";
import { WelcomeGate } from "./WelcomeGate";

import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { SIGNED_OUT_PARAM } from "@/lib/auth/signed-out";
import { TIER_LIMITS, type UserTier } from "@/lib/chat/tier";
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
   * Kullanıcının katmanı — SUNUCUDA çözülür (bkz. app/page.tsx).
   *
   * Arayüz bunu kendi hesaplayamaz: yönetici listesi sunucu tarafındaki bir
   * ortam değişkeninde ve orada kalmalı. Varsayılan `guest`, gömülü sürümün
   * durumu (bkz. app/embed/page.tsx).
   */
  tier?: UserTier;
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
  tier = "guest",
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
  const {
    isGuestAccepted,
    accept: acceptGuest,
    reset: resetGuest,
  } = useGuestMode();
  const signInFromLock = useGoogleSignIn();

  /**
   * Çıkıştan sonra açılış ekranına dön.
   *
   * `/auth/signout` çıkışı yaptıktan sonra `?cikis=1` ile geri gönderiyor;
   * eski "misafir olarak devam et" tercihini yalnızca tarayıcı silebilir
   * (bkz. app/auth/signout/route.ts).
   *
   * Adres çubuğu da temizleniyor: parametre kalsaydı kullanıcı sayfayı
   * yenilediğinde ya da bağlantıyı paylaştığında tercih tekrar silinir ve
   * açılış ekranı sebepsiz yere geri gelirdi.
   */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(SIGNED_OUT_PARAM) !== "1") return;

    resetGuest();

    url.searchParams.delete(SIGNED_OUT_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [resetGuest]);

  /**
   * Karakter sınırı katmandan geliyor. Burada okunması bir GÖSTERİM kolaylığı;
   * bağlayıcı olan sunucudaki aynı hesap (bkz. app/api/chat/route.ts).
   *
   * Katman artık PROP olarak geliyor, "user varsa üye" diye tahmin edilmiyor:
   * o tahmin yönetici katmanını göremediği için sınırı olduğundan düşük
   * gösteriyordu.
   */
  const maxChars = TIER_LIMITS[tier].maxMessageChars;

  /** Önceki sohbetler — giriş yapılmışsa hesaptan, değilse hiç. */
  const { sessions, refresh, remember } = useSessionHistory(user !== null);

  /** Mobil çekmece. Masaüstünde kullanılmaz; orada çubuk akışın parçası. */
  const [isSidebarOpen, setSidebarOpen] = useState(false);

  /** Masaüstü daraltması; tercih tarayıcıda saklanıyor. */
  const { isCollapsed, toggle: toggleCollapse } = useSidebarCollapsed();

  const [isSettingsOpen, setSettingsOpen] = useState(false);

  /**
   * Geçici sohbet — oturum geçmiş listesinde görünmez.
   *
   * Tercih KALICI DEĞİL: sayfa yenilenince kapalıya döner. Kasıtlı — kullanıcı
   * geçici modu bir sohbet için açıyor, kalıcı bir ayar olarak değil; unutulup
   * açık kalması, sonraki sohbetlerin sessizce geçmişten düşmesi demek olurdu.
   */
  const [isTemporary, setTemporary] = useState(false);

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
            /**
             * Yalnızca oturum kurulurken anlamlı; sunucu da bunu böyle
             * uyguluyor (bkz. app/api/chat/route.ts).
             */
            ...(isTemporary ? { temporary: true } : {}),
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
        /**
         * Geçici sohbetin kimliği tarayıcıya YAZILMAZ. Sunucu zaten listeden
         * düşürüyor; kimliği burada tutmak, giriş yapıldığında o sohbetin
         * "anonim dönemden kalan" yoldan listeye sızması demek olurdu.
         */
        if (!isTemporary) {
          remember(data.sessionId);
          void refresh();
        }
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
    [sessionId, isTemporary, remember, refresh],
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
        user={user}
        isOpen={isSidebarOpen}
        isCollapsed={isCollapsed}
        onSelect={(id) => void handleSelectSession(id)}
        onNew={handleNewChat}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={toggleCollapse}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <SettingsDialog
        user={user}
        isOpen={isSettingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {/* `min-w-0`: uzun ürün adları esnek sütunu taşırmasın. */}
      <div className="flex min-w-0 flex-1 flex-col">
      {/* --- Başlık --- */}
      {/*
        Başlık SADELEŞTİ. Marka ve hesap kenar çubuğuna taşındığı için burada
        yalnızca üç şey kaldı: mobilde menüyü açan düğme, akışın hangi
        aşamasında olduğumuz ve iki ikon.

        `h-14` kenar çubuğunun başlık yüksekliğiyle AYNI — ikisi farklı olsaydı
        logo ile sohbet başlığı aynı hizada durmaz, arayüz eğri görünürdü.
      */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/80 px-3 backdrop-blur-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          {/* Yalnızca mobilde: çekmeceyi açar. */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Sohbetleri aç"
            className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground md:hidden"
          >
            <PanelLeft className="size-4" aria-hidden />
          </button>

          {/*
            Marka adı YALNIZCA mobilde. Masaüstünde kenar çubuğunun tepesinde
            zaten duruyor; iki kez yazmak aynı bilgiyi iki kez kaplamak olurdu.
          */}
          <span className="truncate text-sm font-semibold md:hidden">
            BioMatch
          </span>

          <div className="hidden md:block">
            <StageProgress current={stage} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/*
            GEÇİCİ SOHBET.

            Etiket "geçici" ama vaat DAR ve başlıkta (`title`) açıkça yazıyor:
            sohbet geçmiş listende görünmez — sunucudan silinmez. Bu ayrım
            şart. "Geçici" kelimesi bu tür uygulamalarda yaygın olarak
            "hiç saklanmıyor" anlamında kullanılıyor; sakladığımız bir şeyi
            öyle adlandırıp susmak kullanıcıyı yanıltmak olurdu.

            Yalnızca sohbet BAŞLAMADAN önce değiştirilebilir: sunucu bayrağı
            oturum kurulurken okuyor, sonradan basmak sessizce hiçbir şey
            yapmazdı.
          */}
          <button
            type="button"
            onClick={() => setTemporary((previous) => !previous)}
            disabled={sessionId !== null}
            aria-pressed={isTemporary}
            title={
              sessionId !== null
                ? "Geçici sohbet yalnızca yeni bir sohbet başlatmadan önce açılabilir"
                : "Geçici sohbet: geçmiş listende görünmez. Sunucuda saklanmaya devam eder."
            }
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors",
              "disabled:cursor-not-allowed disabled:opacity-40",
              isTemporary
                ? "bg-brand/10 text-brand"
                : "text-muted hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {isTemporary ? (
              <EyeOff className="size-4" aria-hidden />
            ) : (
              <Eye className="size-4" aria-hidden />
            )}
            <span className="hidden sm:inline">Geçici sohbet</span>
          </button>

          {/*
            Yeni sohbet BAŞLIKTA da var ve bu bilinçli bir tekrar: mobilde
            kenar çubuğu kapalı geliyor, oradaki düğmeye ulaşmak için önce
            çekmeceyi açmak gerekirdi. En sık yapılan eylem iki tık uzakta
            olmamalı.
          */}
          <button
            type="button"
            onClick={handleNewChat}
            aria-label="Yeni sohbet"
            title="Yeni sohbet"
            className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground md:hidden"
          >
            <SquarePen className="size-4" aria-hidden />
          </button>

          <ThemeToggle className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground" />
        </div>
      </header>

      {/* Aşama göstergesi mobilde başlığa sığmıyor; kendi satırına iniyor. */}
      <div className="flex justify-center border-b border-border bg-surface/40 px-3 py-1.5 md:hidden">
        <StageProgress current={stage} />
      </div>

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
      {/*
        Giriş alanının ÇUBUĞU KALDIRILDI: üst çizgi, zemin ve bulanıklık yok.
        Artık sayfayı yatay olarak bölen bir şerit değil, akışın altında duran
        serbest bir kutu — kabuk daha sakin görünüyor.

        Güvenli, çünkü çakışma yok: bu blok esnek sütunun son satırı, mesaj
        akışı ise `flex-1`. Kutu içeriğin üstüne binmiyor, dolayısıyla arkasını
        kapatacak bir zemine de ihtiyaç duymuyor. Konumu yine sabit; yalnızca
        görsel kabuğu gitti.
      */}
      <div className="shrink-0 px-4 pb-3 pt-2 sm:px-6">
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
