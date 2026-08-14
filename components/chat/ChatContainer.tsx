"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  MessageSquarePlus,
  PanelLeft,
  RotateCcw,
  SquarePen,
} from "lucide-react";

import type { AuthUser } from "./AuthButton";
import { ChatSidebar } from "./ChatSidebar";
import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";
import { useSessionHistory } from "./useSessionHistory";
import { FeedbackDialog } from "./FeedbackDialog";
import { ProjectsLink } from "./ProjectsLink";
import { SettingsDialog } from "./SettingsDialog";
import { useSidebarCollapsed } from "./useSidebarCollapsed";

import { CinematicThemeSwitcher } from "@/components/ui/cinematic-theme-switcher";
import { readChatStream } from "@/lib/chat/stream";
import { TIER_LIMITS, type UserTier } from "@/lib/chat/tier";
import { WELCOME_BODY, greetingName } from "@/lib/chat/welcome";
import { cn } from "@/lib/utils";
import type {
  ChatMessage,
  ChatProgressPhase,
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
  /**
   * Adres çubuğundan gelen oturum kimliği (`/c/{id}`); `/` için null.
   *
   * Yalnızca AÇILIŞ değeri: sonraki sohbet geçişleri istemcide yapılıyor ve
   * adresi `router` güncelliyor.
   */
  initialSessionId?: string | null;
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
   * Geri bildirim düğmesi gösterilsin mi?
   *
   * Gömülü sürümde KAPALI: `/embed` üçüncü taraf sitelerde iframe içinde
   * çalışıyor ve orada giriş yok — gönderilemeyecek bir düğme göstermek
   * anlamsız olurdu (bkz. app/embed/page.tsx).
   *
   * Eskiden bu bayrak açılış ekranını da kapatıyordu. Artık gerekmiyor: giriş
   * ekranı kendi rotasında ve kapıyı sunucu yönetiyor; `/embed` o kapının
   * kapsamı dışında (bkz. middleware.ts).
   */
  showFeedback?: boolean;
  /**
   * "Diğer projelerim" bağlantısı gösterilsin mi?
   *
   * Gömülü sürümde KAPALI ve gerekçesi geri bildirim düğmesininkiyle aynı
   * ailede: `/embed` üçüncü taraf sitelerde iframe içinde çalışıyor. Oraya
   * BioMatch'in sahibinin kişisel portföyüne çıkan bir bağlantı koymak,
   * gömmeyi yapan sitenin ziyaretçisini habersizce başka bir yere davet etmek
   * olurdu — gömen kişinin kabul ettiği şey sohbet, reklam alanı değil.
   */
  showProjectsLink?: boolean;
  className?: string;
}

/**
 * Sahibin diğer işlerinin durduğu adres.
 *
 * Sabit ve KODDA: bir ortam değişkeni olsaydı tanımlanmadığı her dağıtımda
 * düğme boşa tıklanırdı. Değişmesi kod değişikliği gerektirir ve bu doğru —
 * yılda bir kez bile değişmeyecek bir adres için sessizce kırılabilen bir
 * yapılandırma kurmanın karşılığı yok.
 */
const PROJECTS_URL = "https://projects.bilalgurkansanli.com";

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
  initialSessionId = null,
  user,
  tier = "guest",
  showFeedback = true,
  showProjectsLink = true,
  className,
}: ChatContainerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);

  /**
   * `/c/{id}` ile DOĞRUDAN girildiğinde döküm hâlâ yolda mı?
   *
   * Bu durumda ekranda henüz yalnızca karşılama mesajı var ve `isFreshChat`
   * ona bakıp açılış ekranını çiziyordu: kullanıcı var olan bir sohbete
   * girerken bir anlığına "Merhaba X, ben BioMatch" görüyor, sonra ekran
   * dökümle değişiyordu. Bayrak, o aradaki kareyi kapatıyor.
   *
   * Sohbetler arası GEÇİŞTE kullanılmıyor: orada eski mesajlar zaten ekranda
   * duruyor ve yerlerini yenilerine bırakmaları için bir ara ekrana gerek yok.
   */
  const [isBootLoading, setBootLoading] = useState(Boolean(initialSessionId));
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId);
  const [stage, setStage] = useState<ConversationStage>("GREETING");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Bekleyen turun sunucudan bildirilen aşaması.
   *
   * Başlangıç değeri sunucunun ilk olayıyla AYNI (`thinking`) ve bu bir yedek:
   * olay gelene kadar geçen birkaç yüz milisaniyede gösterge boş kalmasın.
   * Sunucu sessiz kalırsa aşama hiç değişmez — bu bilinçli. Eski gösterge
   * aşamaları kendi zamanlayıcısıyla ilerletiyordu, yani hiçbir şey olmasa da
   * ekranda bir şeyler oluyormuş gibi görünüyordu.
   */
  const [phase, setPhase] = useState<ChatProgressPhase>("thinking");

  /**
   * Hak doldu; yazma alanı kapalı. Sunucu her yanıtta bildiriyor
   * (bkz. types/chat.ts, `locked`).
   */
  const [isLocked, setLocked] = useState(false);
  const signInFromLock = useGoogleSignIn();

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
  const { sessions, refresh, remember, failed: historyFailed } =
    useSessionHistory(user !== null);

  /** Mobil çekmece. Masaüstünde kullanılmaz; orada çubuk akışın parçası. */
  const [isSidebarOpen, setSidebarOpen] = useState(false);

  /**
   * Çekmece parmakla SÜRÜKLENEBİLİYOR — jest `ChatSidebar` içinde kuruluyor
   * (bkz. useDrawerDrag), çünkü panele ve karartmaya doğrudan stil yazması
   * gerekiyor ve o öğeler orada.
   */

  /** Masaüstü daraltması; tercih tarayıcıda saklanıyor. */
  const { isCollapsed, toggle: toggleCollapse } = useSidebarCollapsed();

  /**
   * Sunucudan bildirilen arama hakkı. İlk turdan önce null — o ana kadar
   * gösterge katmanın sınırını yazıyor (bkz. QuotaMeter).
   */
  const [quota, setQuota] = useState<ChatResponseBody["quota"] | null>(null);

  const [isSettingsOpen, setSettingsOpen] = useState(false);

  /**
   * Geri bildirim penceresi ChatContainer'da tutuluyor çünkü İKİ tetikleyicisi
   * var: masaüstünde yüzen düğme, mobilde kenar çubuğundaki satır. Durum
   * bileşenin içinde kalsaydı kenar çubuğu onu açamazdı.
   */
  const [isFeedbackOpen, setFeedbackOpen] = useState(false);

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
  /**
   * Adres çubuğunu sohbete eşitler — YALNIZCA ÜYELER İÇİN.
   *
   * Misafir ve geçici sohbetler `/` adresinde kalır ve bu bilinçli:
   *   • Misafirin sohbeti bir hesaba bağlı değil; koruması yalnızca kimliğin
   *     tahmin edilemezliği. Adres çubuğuna taşımak (ekran görüntüsü,
   *     kopyalanan bağlantı) sızma ihtimalini karşılıksız artırırdı — misafirin
   *     zaten geçmişi yok, geri dönebileceği bir liste de yok.
   *   • Geçici sohbetin amacı iz bırakmamak; adres çubuğuna yazılması ve
   *     tarayıcı geçmişine düşmesi o amaca doğrudan ters.
   */
  const isSignedIn = user !== null;

  const syncUrl = useCallback(
    (id: string | null, mode: "push" | "replace") => {
      if (!isSignedIn || isTemporary) return;

      // Kimliksiz sohbetin adresi `/` DEĞİL `/sohbet`; `/` artık tanıtım sayfası.
      const path = id ? `/c/${id}` : "/sohbet";
      if (window.location.pathname === path) return;

      /**
       * `router.push` DEĞİL, doğrudan History API.
       *
       * Fark davranışsal, üslup değil: `router.push` gerçek bir ROTA GEÇİŞİ
       * yapıyor. `/` ile `/c/{id}` ayrı segmentler olduğu için React ağacı
       * sökülüp yeniden kuruluyor ve `ChatContainer`ın durumu (mesajlar dahil)
       * `initialMessages`'a sıfırlanıyordu — kullanıcı sohbet değiştirdiğinde
       * bütün döküm bir saniyeliğine siliniyor, döküm sunucudan gelince geri
       * geliyordu. Rapor edilen hata tam olarak buydu.
       *
       * History API sayfayı yeniden yüklemiyor, yalnızca adres çubuğunu
       * güncelliyor; bileşen ayakta kalıyor ve eski mesajlar yenileri gelene
       * kadar ekranda duruyor. Next bu iki çağrıyı kendi router'ıyla eşitliyor,
       * yani `usePathname` / `useSearchParams` doğru değeri okumaya devam
       * ediyor (bkz. node_modules/next/dist/docs/01-app/01-getting-started/
       * 04-linking-and-navigating.md — "Native History API").
       */
      if (mode === "replace") window.history.replaceState(null, "", path);
      else window.history.pushState(null, "", path);
    },
    [isSignedIn, isTemporary],
  );

  const requestReply = useCallback(
    async (text: string) => {
      setError(null);
      setIsPending(true);
      // Her tur baştan başlar; önceki turun son aşaması görünür kalmasın.
      setPhase("thinking");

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
           * HIZLI RETLER DÜZ JSON. Akış yalnızca 200 yanıtlarda var; hız sınırı
           * ve doğrulama hataları gövdeye tek bir nesne yazıyor (bkz.
           * app/api/chat/route.ts).
           *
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

        /**
         * Yanıt AKIŞ hâlinde geliyor: aşama bildirimleri ekrana anında
         * düşüyor, gövde son olayla birlikte geliyor (bkz. lib/chat/stream.ts).
         *
         * Aşağıdaki her şey aynen eskisi gibi çalışıyor — `data` de eskisiyle
         * aynı nesne. Değişen tek şey onu beklerken kullanıcının boş bir
         * göstergeye bakmıyor olması.
         */
        const data = await readChatStream(response, setPhase);

        setSessionId(data.sessionId);
        /**
         * `replace` — `push` DEĞİL: yeni sohbet `/` adresinde başlıyor ve ilk
         * mesajdan sonra kimliğini alıyor. `push` olsaydı geri tuşu kullanıcıyı
         * az önce terk ettiği BOŞ sohbete döndürürdü; oysa geri gitmek
         * istediği yer bir önceki sayfa.
         */
        syncUrl(data.sessionId, "replace");
        setStage(data.stage);
        setMessages((previous) => [...previous, data.message]);
        /**
         * Kilit yalnızca AÇILIR, kapanmaz. Sunucu kilidi bir kez bildirdiyse
         * hak bitmiştir; sonraki bir yanıtın alanı bilgi vermemesi (örneğin
         * eski bir sohbet açıldığında) onu geri açmamalı.
         */
        if (data.locked) setLocked(true);

        /**
         * Arama hakkı göstergesi güncelleniyor.
         *
         * `locked` gibi tek yönlü DEĞİL: sayaç hem artabilir hem (arıza
         * iadesinde) azalabilir, o yüzden gelen değer olduğu gibi yazılıyor.
         * Alan yoksa eski değer korunuyor — sınırsız katmanda ve sayaç
         * ölçülemediğinde sunucu bu alanı hiç göndermiyor (bkz. types/chat.ts).
         */
        if (data.quota) setQuota(data.quota);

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
    [sessionId, isTemporary, remember, refresh, syncUrl],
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

  /**
   * Bir sohbetin dökümünü sunucudan çekip ekrana kurar.
   *
   * Hem geçmişten seçmede hem de `/c/{id}` ile doğrudan girişte kullanılıyor;
   * iki yol da aynı davranışı göstermek zorunda.
   */
  const loadSession = useCallback(
    async (id: string) => {
      // Uçuştaki istek varsa iptal et; eski sohbete yeni yanıt düşmesin.
      abortRef.current?.abort();
      setError(null);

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
    [initialMessages],
  );

  /**
   * `/c/{id}` ile doğrudan girildiğinde sohbeti yükler.
   *
   * Sunucuda çizilemiyor: döküm kullanıcının oturum çerezine bağlı ve
   * `ChatContainer` bir Client Component. Etki bir kez, açılışta çalışır —
   * sonraki geçişleri `handleSelectSession` yapıyor.
   */
  useEffect(() => {
    if (!initialSessionId) return;

    let cancelled = false;

    void (async () => {
      if (cancelled) return;
      await loadSession(initialSessionId);
      /**
       * `await`'ten SONRA — efekt gövdesinde senkron `setState` cascading
       * render tetikliyor ve lint bunu reddediyor. Burada zaten bir
       * bekleyişin ardından çalışıyor.
       */
      if (!cancelled) setBootLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // Yalnızca açılış kimliği için; `loadSession` her render'da yeni referans
    // olmadığı hâlde bağımlılığa eklenirse sohbet her mesajdan sonra yeniden
    // yüklenirdi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSessionId]);

  /** Geçmişten bir sohbeti açar. */
  const handleSelectSession = useCallback(
    async (id: string) => {
      if (id === sessionId) {
        setSidebarOpen(false);
        return;
      }

      setSidebarOpen(false);
      /**
       * `push` — `replace` değil: sohbetler arası geçiş kullanıcının yaptığı
       * bir GEZİNME. Geri tuşu önceki sohbete dönmeli.
       */
      syncUrl(id, "push");
      await loadSession(id);
    },
    [loadSession, sessionId, syncUrl],
  );

  /** Sıfırdan yeni bir sohbet. */
  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();

    setSessionId(null);
    syncUrl(null, "push");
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
  }, [initialMessages, syncUrl]);

  /**
   * ---------------------------------------------------------------------------
   * Geçmiş satırı eylemleri
   * ---------------------------------------------------------------------------
   * Üçü de aynı kalıpta: sunucuya yaz, sonra listeyi tazele. Liste sunucudan
   * geliyor (bkz. useSessionHistory), yani yerel bir kopyayı elle güncellemek
   * ikinci bir gerçek kaynak yaratırdı.
   *
   * İYİMSER GÜNCELLEME YOK ve bu bilinçli: üç eylem de tek bir isteklik ve
   * anında dönüyor. Yanlış giden bir sabitlemeyi geri almak, kullanıcıya bir
   * an için doğruymuş gibi gösterip sonra geri sarmaktan iyi.
   */
  const handleRenameSession = useCallback(
    async (id: string, title: string) => {
      const response = await fetch(`/api/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });

      if (!response.ok) throw new Error("Sohbet yeniden adlandırılamadı.");
      await refresh();
    },
    [refresh],
  );

  const handleTogglePinSession = useCallback(
    async (id: string, isPinned: boolean) => {
      const response = await fetch(`/api/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned }),
      });

      if (!response.ok) throw new Error("Sohbet sabitlenemedi.");
      await refresh();
    },
    [refresh],
  );

  /**
   * Paylaşım bağlantısı üretir ve URL'i döndürür.
   *
   * Panoya kopyalamayı ÇAĞIRAN yapıyor (bkz. ChatSidebar): `navigator.clipboard`
   * yalnızca kullanıcı hareketinin ardından çalışıyor, o hareket de menüdeki
   * tıklama. Kopyalamayı buraya taşımak araya bir `await` daha sokardı.
   */
  const handleShareSession = useCallback(async (id: string) => {
    const response = await fetch(`/api/sessions/${id}/share`, {
      method: "POST",
    });

    if (!response.ok) throw new Error("Paylaşım bağlantısı oluşturulamadı.");

    const data = (await response.json()) as { url?: string };

    /**
     * Liste tazeleniyor ki `isShared` dolsun ve menü bir sonraki açılışta
     * "Paylaş" yerine "Bağlantıyı kopyala" + "Paylaşımı kaldır" göstersin.
     */
    await refresh();

    return data.url ?? null;
  }, [refresh]);

  /**
   * Paylaşımı geri alır.
   *
   * Ardından liste TAZELENİYOR: `isShared` oradan geliyor ve tazelenmezse menü
   * hâlâ "Paylaşımı kaldır" göstermeye devam ederdi — kullanıcı işlemin
   * gerçekleşmediğini sanırdı.
   */
  const handleUnshareSession = useCallback(
    async (id: string) => {
      const response = await fetch(`/api/sessions/${id}/share`, {
        method: "DELETE",
      });

      if (!response.ok) throw new Error("Paylaşım kaldırılamadı.");

      await refresh();
    },
    [refresh],
  );

  const handleDeleteSession = useCallback(
    async (id: string) => {
      const response = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Sohbet silinemedi.");

      /**
       * AÇIK OLAN sohbet silindiyse ekran boş bir dökümle kalmamalı; yeni bir
       * sohbete düşülüyor. Sıra önemli: önce ekran temizleniyor, sonra liste
       * tazeleniyor — tersinde silinen sohbet bir kare boyunca açık kalırdı.
       */
      if (id === sessionId) handleNewChat();

      /**
       * `localStorage` listesinden ayrıca düşürmeye gerek yok: özet çekimi
       * sunucudan dönmeyen kimlikleri kendisi ayıklıyor (bkz.
       * useSessionHistory, `fetchSummaries`).
       */
      await refresh();
    },
    [sessionId, handleNewChat, refresh],
  );

  // Hızlı yanıtlar yalnızca son asistan mesajında ve bekleme yokken anlamlıdır.
  const lastMessage = messages.at(-1);
  const quickReplies =
    !isPending && !isLocked && lastMessage?.role === "ASSISTANT"
      ? (lastMessage.quickReplies ?? [])
      : [];

  /**
   * HENÜZ KONUŞULMAMIŞ yeni bir sohbet mi?
   *
   * Öyleyse akış + alttaki giriş kutusu yerine ORTALANMIŞ açılış düzeni
   * çiziliyor: selam, ne yaptığımızın özeti ve yazma alanı ekranın ortasında.
   * Boş bir akışın tepesinde tek bir balon ve en altta bir kutu, ekranın
   * çoğunu boş bırakıp kullanıcıyı iki ayrı yere baktırıyordu.
   *
   * Üç koşulun üçü de gerekli:
   *   `sessionId === null` — geçmişten açılan boş bir sohbet AÇILIŞ DEĞİLDİR;
   *                          o sohbetin kimliği var ve akışa dönmeli.
   *   `messages.length <= 1` — listede yalnızca karşılama mesajı var.
   *   `!isPending`          — ilk mesaj gönderildiği anda düzen akışa geçsin;
   *                          yoksa "yazıyor" göstergesi çizilecek yer bulamaz.
   */
  const isFreshChat = sessionId === null && messages.length <= 1 && !isPending;

  /** Başlıkta kullanılan hitap; giriş yoksa "Misafir". */
  const displayName = greetingName(user?.name);

  /**
   * Yazma alanı — kilit paneli, giriş kutusu ve sorumluluk notu.
   *
   * DEĞİŞKENE ALINDI çünkü iki farklı düzende, iki farklı yerde çiziliyor:
   * açılışta ortada, sohbet başladıktan sonra altta. İki kez yazılsaydı
   * ikisinden birine yapılan düzeltme diğerine geçmez ve iki ekran sessizce
   * ayrışırdı — kilit metni gibi doğruluğu önemli bir şey için kabul edilemez.
   */
  const inputBlock = (
    <>
      {/*
        Kilit paneli giriş alanının ÜSTÜNDE: kullanıcı önce neden yazamadığını,
        sonra yazamadığı alanı görüyor. Tersi sıralamada kapalı bir kutuyla
        karşılaşıp sebebini aramak zorunda kalırdı.
      */}
      {isLocked ? (
        <div
          role="status"
          className="mb-3 flex flex-col gap-3 rounded-xl border border-brand/40 bg-brand/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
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
        Sorumluluk notu — tek cümle.

        Kısaltılmadan önce iki şey söylüyordu: ürün seçimi/gerekçesi yapay zeka
        üretimi olduğu için yanılabilir, VE fiyatlar pazaryerlerinden çekildiği
        için anlık olmayabilir. İkincisi bilinçli olarak düşürüldü; kutunun
        altındaki üç satırlık uyarı, her ekranda okunmayan bir duvar hâline
        gelmişti.

        Fiyatın değişebileceği artık burada YAZMIYOR. Söylenmesi gerekirse
        doğru yer ürün kartı: uyarı, fiyatın kendisinin yanında dururken
        okunur (bkz. components/chat/ProductCard.tsx).
      */}
      <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
        BioMatch bir yapay zeka asistanı olduğu için hata yapabilir.
      </p>
    </>
  );

  return (
    /**
     * KABUK AKIŞIN DIŞINDA (`fixed`), akışta duran bir `h-dvh` kutusu DEĞİL.
     *
     * Bildirilen hata: asistan düşünürken sayfanın kendisi aşağı
     * kaydırılabiliyor ve altında koca bir boşluk açılıyor.
     *
     * Sebep, eski kurgunun kırılgan bir eşitliğe güvenmesiydi: kabuk akışın
     * içinde `h-dvh` ile duruyordu, yani "belge tam olarak ekran kadar" olsun
     * diye yüksekliğin ekranla BİREBİR eşleşmesi gerekiyordu. O eşitliği bozan
     * her şey — tarayıcının dinamik araç çubuğu, yakınlaştırma oranındaki
     * ondalık yuvarlama, yatay kaydırma çubuğunun açtığı yer — belgeyi bir
     * miktar uzatıyor ve sayfa kaydırılabilir hâle geliyor. Mesaj listesi kendi
     * içinde kaydığı için de kullanıcı, başlık ya da giriş alanı üzerinde
     * tekerleği çevirdiğinde bu kez SAYFAYI kaydırıyor.
     *
     * `fixed inset-x-0 top-0` ile kabuk akıştan çıkıyor: gövdenin içinde
     * yüksekliğe katkısı olan hiçbir öğe kalmıyor, dolayısıyla belge ekranı
     * hiçbir koşulda aşamıyor. Yükseklik yine `h-dvh` — mobildeki dinamik
     * araç çubuğu davranışı değişmesin diye bilerek korundu.
     *
     * Ortamımda hata yeniden üretilemedi (belge hiçbir ölçümde ekranı aşmadı);
     * bu düzeltme sebebi tahmin etmek yerine BAĞIMLILIĞI kaldırıyor — kabuk
     * artık ne kadar uzun olursa olsun sayfayı kaydırılabilir yapamaz.
     */
    <div className={cn("fixed inset-x-0 top-0 flex h-dvh", className)}>
      <ChatSidebar
        sessions={sessions}
        historyFailed={historyFailed}
        activeId={sessionId}
        user={user}
        isOpen={isSidebarOpen}
        isCollapsed={isCollapsed}
        onSelect={(id) => void handleSelectSession(id)}
        onNew={handleNewChat}
        onClose={() => setSidebarOpen(false)}
        onOpen={() => setSidebarOpen(true)}
        onToggleCollapse={toggleCollapse}
        onOpenSettings={() => setSettingsOpen(true)}
        tier={tier}
        quota={quota}
        onRename={handleRenameSession}
        onTogglePin={handleTogglePinSession}
        onDelete={handleDeleteSession}
        onShare={handleShareSession}
        onUnshare={handleUnshareSession}
      />

      <SettingsDialog
        user={user}
        isOpen={isSettingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {/*
        Geri bildirim düğmesi — sağ altta sabit.

        `showFeedback` ile birlikte kapanıyor: gömülü sürüm (`/embed`) üçüncü taraf
        sitelerde iframe içinde çalışıyor ve orada giriş yok, dolayısıyla
        gönderilemeyecek bir düğme göstermek anlamsız olurdu.
      */}
      {showFeedback ? (
        <FeedbackDialog
          isSignedIn={user !== null}
          sessionId={sessionId}
          open={isFeedbackOpen}
          onOpenChange={setFeedbackOpen}
        />
      ) : null}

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
      {/*
        ÜÇ SÜTUN: sol | orta | sağ. Ortadaki bağlantının başlığın TAM ORTASINDA
        durması için kenar sütunların ikisi de `flex-1` — eşit büyüyorlar, yani
        aralarında kalan öğe gerçek merkeze oturuyor. Sütunlar eşit olmasaydı
        (soldaki aşama göstergesi, sağdaki iki düğme + tema anahtarı) bağlantı
        gözle görülür biçimde yana kayardı.

        MUTLAK KONUM (`absolute left-1/2`) ÖNCE DENENDİ VE GERİ ALINDI. Ortalama
        doğruydu ama akıştan çıktığı için kimseyi itemiyordu: 1024 pikselde
        32 piksellik ikon bile sağdaki "Geçici sohbet" düğmesinin üstüne
        biniyordu (ölçüldü: −37 piksel). Sebep, hesabın EKRAN değil BAŞLIK
        genişliğine bağlı olması — kenar çubuğu (288px) başlıktan düşüyor ve
        orta ile kenarlar birbirine yaklaşıyor. Flex'te böyle bir durum
        yapısal olarak oluşamaz: sütunlar birbirini iter, üst üste binmez.
      */}
      {/*
        ÜST GÜVENLİ ALAN — çentik / durum çubuğu.

        Yükseklik `h-14` DEĞİL `calc(3.5rem + env(...))`, çünkü kutu modeli
        `border-box`: yalnızca `pt` eklemek başlığı yükseltmez, İÇİNİ ezerdi —
        56 piksellik şeritte tema anahtarı (48px) ve düğmeler zaten sınırda.
        Yükseklik de birlikte büyüyünce içerik eski ölçüsünü koruyor, şerit
        yalnızca çentiğin altından başlıyor.

        Tarayıcı sekmesinde bu değer çoğunlukla sıfır (üstteki alanı tarayıcının
        kendi arayüzü kaplıyor); asıl karşılığını ana ekrana eklenmiş, tam ekran
        çalışan sürümde veriyor (bkz. app/manifest.ts — `display: standalone`).
      */}
      <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-border bg-surface/80 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-sm sm:px-4">
        {/*
          `lg:ml-20` SÜTUNUN KENDİSİNDE, içindeki aşama göstergesinde değil —
          ve bu fark ölçülebilir. Sağ sütunda `lg:mr-20` var; o boşluk kaptan
          düşüldüğü için iki `flex-1` sütun eşit paylaşsa bile ORTA sütun sola
          kayıyordu (ölçüldü: −40 piksel, yani boşluğun tam yarısı). Aynı payı
          sola da vermek dengeyi kuruyor.

          Gösterge görsel olarak AYNI yerde kalıyor: içeriden alınan 80 piksel
          dışarıdan geri veriliyor.
        */}
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:ml-20">
          {/* Yalnızca mobilde: çekmeceyi açar. */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Sohbetleri aç"
            className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:size-9 md:hidden"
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

          {/*
            İçeri çekme artık SÜTUNDA (yukarıdaki `lg:ml-20`), burada değil.
            Gerekçe orada yazılı: boşluk buradayken sütun genişliklerine
            girmiyor ve ortadaki bağlantıyı sola kaydırıyordu.
          */}
          <div className="hidden md:block">
            <StageProgress current={stage} />
          </div>
        </div>

        {/*
          DİĞER PROJELER — başlığın ORTA sütunu.

          `<a>`, `<button>` DEĞİL. Gidilecek bir adres varsa doğru etiket budur:
          tarayıcının orta tık / yeni sekmede aç / adresi kopyala davranışları
          hazır gelir ve ekran okuyucu bunu "bağlantı" diye okur.

          YENİ SEKMEDE açılıyor. Aynı sekmede gitseydi, sohbetin ortasındaki
          kullanıcı yazdığı her şeyi bırakıp çıkardı. `rel="noopener noreferrer"`
          ŞART: `noopener` olmadan açılan sayfa `window.opener` üzerinden bu
          sekmeyi başka bir adrese yönlendirebiliyor (sekme ele geçirme).

          `shrink-0`: dar başlıkta bağlantı ezilip metni sarmasın. Sıkışma
          kenar sütunlarda oluyor — orada `min-w-0` var ve aşama göstergesi
          zaten `md:` altında gizli.

          METİN EŞİĞİ `xl:` — ölçümle bulundu. Ortadaki sütun, kenarlardan artan
          yerin tamamını kaplayabiliyor; 197 piksellik tam metin daha dar
          başlıklarda kenar sütunları sıkıştırıp aşama göstergesini kırpıyordu.
          Hesap EKRAN değil BAŞLIK genişliğine bağlı: kenar çubuğu 288 piksel
          alıyor, yani 1024'lük ekranda başlığa 736 piksel kalıyor. `xl:`
          eşiğinde (1280 ekran → 992 başlık) üçü de rahat sığıyor; altında
          32 piksellik ikon kalıyor ve `title` ile `aria-label` ne olduğunu
          söylüyor.
        */}
        {showProjectsLink ? <ProjectsLink href={PROJECTS_URL} /> : null}

        {/*
          Eylem grubu sağ kenara YASLANMIYOR — geniş ekranda içeri çekiliyor.

          `lg:` altında sabit: 80 + 96 piksellik boşluk, dar bir başlıkta
          "Geçici sohbet"i ezip aşama göstergesinin üstüne bindirirdi. Eşik
          `md:` değil `lg:`: 768'de kenar çubuğu (288px) düşüldükten sonra
          başlığa 480 piksel kalıyor ve o genişlikte bu boşluklar sığmıyor.
        */}
        <div className="flex flex-1 items-center justify-end gap-1 lg:mr-20">
          {/*
            GEÇİCİ SOHBET.

            İpucu (`title`) YALNIZCA yapılan işi söylüyor: sohbet geçmiş
            listende görünmez. Vaadin bu kadar dar kalması bilinçli —
            uygulamanın gerçekten yaptığı şey bu (bkz. lib/chat/session-store.ts,
            listeleme sorgusuna eklenen `isTemporary: false` filtresi).

            Eskiden cümlenin devamında "Sunucuda saklanmaya devam eder."
            yazıyordu; kaldırıldı. Kalan cümle hâlâ DOĞRU, yalnızca daha az
            şey söylüyor. Buraya listede görünmemenin ötesinde bir güvence
            (silinme, saklanmama) yazılmamalı: "geçici" kelimesi bu tür
            uygulamalarda yaygın olarak "hiç saklanmıyor" anlamında okunuyor
            ve sakladığımız bir şey için öyle bir söz vermek yanıltıcı olurdu.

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
                : "Geçici Sohbet: geçmiş listende görünmez."
            }
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors",
              // Dokunma hedefi mobilde 40px; masaüstünde eski ölçü.
              "min-h-10 min-w-10 sm:min-h-0 sm:min-w-0",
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
            className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:size-9 md:hidden"
          >
            <SquarePen className="size-4" aria-hidden />
          </button>

          {/*
            Tema anahtarı sağ üstte, eskiden sade ikon düğmesinin durduğu yerde.

            `scale` ZORUNLU: anahtarın doğal ölçüsü 64px, başlık ise `h-14`
            (56px). Ölçeksiz konsaydı ya başlığı taşardı ya da başlığı
            büyütmek gerekirdi — ikincisi sohbet akışından kalıcı olarak yer
            götürür ve kenar çubuğunun başlık hizasını da bozardı (ikisinin
            aynı yükseklikte olması şart, bkz. yukarıdaki not).

            0.75 → 78×48px. Başlığın izin verdiği üst sınıra yakın: 56px'lik
            şeritte üstte ve altta 4'er piksel kalıyor. Daha da büyütmek için
            başlığı yükseltmek gerekirdi ve o zaman kenar çubuğunun başlığı da
            birlikte yükselmeliydi (ikisinin aynı hizada olması şart).

            `ml-2` sarmalayıcının `gap-1`ine EKLENİYOR: "Geçici sohbet" ile
            arasında 4px yerine 12px kalıyor. Ölçek büyüdükçe anahtar optik
            olarak ağırlaştı ve 4px'te komşu düğmeye yapışık duruyordu.

            `lg:ml-24` ise dar bir boşluk değil, KASITLI bir ayrım: geniş
            ekranda "Geçici sohbet" sohbete ait bir ayar, tema ise uygulamaya
            ait. Yan yana yapışık durduklarında tek bir düğme kümesi gibi
            okunuyorlardı. Dar ekranda kalkıyor — orada her piksel gerekli.
          */}
          <CinematicThemeSwitcher scale={0.75} className="ml-2 lg:ml-24" />
        </div>
      </header>

      {/*
        --- MOBİL AŞAMA ŞERİDİ ---
        Aşama göstergesi başlığa sığmıyor, kendi satırına iniyor.

        Hizalama ORTALI DEĞİL `justify-between`: şeridin sağ ucu artık boş
        durmuyor, geri bildirim düğmesini taşıyor. Gösterge sola yaslandığında
        okuma yönüyle de uyumlu — kullanıcı soldan sağa "Ürün → Öncelikler →
        Tavsiye" diye ilerliyor.

        GERİ BİLDİRİM NEDEN BURADA: daha önce ekranın sağ altında yüzen bir
        daireydi ve ölçüldü — giriş kutusunun ve sağa hizalı son mesajın üstüne
        biniyordu. Buraya taşındığında hiçbir şeyin üstünü kapatmıyor, kalıcı
        olarak görünür kalıyor ve zaten var olan bir şeridin boş ucunu
        değerlendiriyor. Masaüstünde yüzen düğme aynen duruyor (bkz.
        FeedbackDialog); orada ekran geniş ve çakışma yok.
      */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface/40 px-3 py-1.5 md:hidden">
        <StageProgress current={stage} />

        {/*
          Yalnızca giriş yapmışken: geri bildirim formu hesaba bağlı çalışıyor
          (bkz. FeedbackDialog — `isSignedIn` olmadan hiç çizilmiyor). Misafire
          göstermek, gönderilemeyecek bir düğme göstermek olurdu.

          `/embed`'de de yok: `showFeedback` orada kapalı.
        */}
        {showFeedback && user ? (
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            aria-label="Geri bildirim gönder"
            title="Geri bildirim gönder"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            <MessageSquarePlus className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {isBootLoading ? (
        /*
          --- AÇILIŞTA DÖKÜM BEKLENİYOR ---
          `/c/{id}` ile doğrudan girildi ve mesajlar henüz gelmedi. Ne açılış
          ekranı ne de yarım bir döküm çiziliyor; ikisi de kullanıcıya bir
          anlığına YANLIŞ bir şey göstermek olurdu.
        */
        <div className="flex flex-1 items-center justify-center px-4">
          <span className="text-sm text-muted" role="status">
            Sohbet yükleniyor…
          </span>
        </div>
      ) : isFreshChat ? (
        /*
          --- AÇILIŞ DÜZENİ ---
          Selam, özet ve yazma alanı dikeyde ORTADA.

          `justify-center` + `overflow-y-auto` birlikte: içerik sığdığında
          ortalanıyor, sığmadığında (alçak pencere, klavye açık telefon)
          kaydırılabiliyor. Yalnızca ortalama olsaydı taşan içeriğin üstü
          erişilemez hâle gelirdi — `justify-center` taşmayı iki uçtan birden
          kırpar ve kaydırma o kısmı geri getiremez. `my-auto` ile ortalamak bu
          tuzağa düşmüyor.
        */
        <div className="scrollbar-thin relative flex flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6">
          {/*
            ARKA IŞIK — dekoratif, `aria-hidden`.

            `inset-0` ile sınırlı, negatif kenar payı YOK: bu kap `overflow-y`
            taşıması yönetiyor ve tek eksene taşma kuralı vermek diğerini de
            `auto` yapıyor. Hâle yanlara taşsaydı ekranın altında sebepsiz bir
            yatay kaydırma çubuğu belirirdi. Yayılma hissi gradyanın kendi
            yumuşak durakları ile veriliyor.
          */}
          {/*
            `data-temporary`: renk kararı CSS'te (bkz. app/globals.css).
            Sınıf yerine öznitelik, çünkü bu bir görünüm varyantı değil bir
            DURUM — ve durum okunabilir kalsın: tarayıcıda öğeye bakan biri
            kipin açık olduğunu görüyor.
          */}
          <div
            className="hero-glow absolute inset-0 z-0"
            data-temporary={isTemporary ? "true" : "false"}
            aria-hidden
          />

          {/*
            `relative z-10`: hâle mutlak konumlu, içerik ise akışta. Konumlanmış
            eleman akıştaki kardeşinin ÜSTÜNE boyanır — z-index verilmeseydi
            ışık metnin önüne geçer ve selamı puslandırırdı.
          */}
          <div className="relative z-10 mx-auto my-auto w-full max-w-2xl">
            <div className="mb-6 flex flex-col gap-3 text-center">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Merhaba {displayName}, ben BioMatch.
              </h1>

              <p className="text-sm leading-relaxed text-muted">
                {WELCOME_BODY}
              </p>

              {/*
                Geçici kip açıkken beliren not. Simge başlıktaki düğmenin
                simgesiyle AYNI — kullanıcı bu satırı hangi düğmenin
                getirdiğini aramak zorunda kalmasın.

                `role="status"`: kip klavyeyle de açılabiliyor ve o durumda
                ekranda beliren tek şey bu satır. Duyurulmasaydı ekran okuyucu
                kullanıcısı düğmeye bastığında hiçbir geri bildirim almazdı.
              */}
              {isTemporary ? (
                <p
                  role="status"
                  className="flex items-center justify-center gap-1.5 text-xs text-muted"
                >
                  <EyeOff className="size-3.5 shrink-0" aria-hidden />
                  Geçici sohbet, geçmişe kaydedilmez ve belleğe yansıtılmaz.
                </p>
              ) : null}
            </div>

            {inputBlock}

            {/*
              Hazır seçenekler giriş kutusunun ALTINDA. Akıştaki sıralamanın
              tersi ve bilinçli: burada kutu ekranın odağı, seçenekler ona
              alternatif. Üste konsaydı kullanıcı önce hazır cevapları okur,
              yazma alanını sonra fark ederdi.
            */}
            {quickReplies.length > 0 ? (
              <div className="mt-5">
                <QuickReplies
                  options={quickReplies}
                  disabled={isPending}
                  onSelect={handleSend}
                />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="mt-4 text-center text-sm text-red-500">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <>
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
            <MessageBubble key={message.id} message={message} user={user} />
          ))}

          {isPending ? <TypingIndicator phase={phase} /> : null}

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
      {/*
        ALT GÜVENLİ ALAN — iOS'un ev düğmesi çubuğu.

        `viewport-fit=cover` (bkz. app/layout.tsx) sayfayı ekranın tamamına
        yaydığı için en alttaki şerit artık bize ait; orayı yönetmezsek
        iPhone'un yatay tutamacı doğrudan gönder düğmesinin ve sorumluluk
        notunun ÜSTÜNE oturuyor.

        `pb-3` KORUNUYOR, `env()` onun ÜSTÜNE ekleniyor: `calc()` olmadan
        yazılsaydı tutamacı olmayan cihazlarda `env()` sıfır döner ve kutu
        ekranın en dibine yapışırdı. Bu hâliyle her iki cihazda da doğru:
        tutamaç varsa kadarınca iner, yoksa eski boşluk aynen kalır.
      */}
      <div className="shrink-0 px-4 pt-2 sm:px-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-3xl">{inputBlock}</div>
      </div>
        </>
      )}
      </div>
    </div>
  );
}
