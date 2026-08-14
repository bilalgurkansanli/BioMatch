"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  Check,
  ChevronDown,
  Link2,
  Link2Off,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { ChatMark } from "@/components/brand/ChatMark";
import { Logo } from "@/components/brand/Logo";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import type { UserTier } from "@/lib/chat/tier";
import type { SessionSummary } from "@/lib/chat/session-store";
import { cn } from "@/lib/utils";

import type { AuthUser } from "./AuthButton";
import { QuotaMeter } from "./QuotaMeter";
import { SidebarAccount } from "./SidebarAccount";
import { useDrawerDrag } from "./useDrawerDrag";

/**
 * ---------------------------------------------------------------------------
 * Kenar çubuğu
 * ---------------------------------------------------------------------------
 * Yerleşim, bu arayüz türünün yerleşik alışkanlığını izliyor: marka üstte,
 * eylemler (yeni sohbet / ara) hemen altında, geçmiş ortada, hesap en altta.
 * Kullanıcı bu bölgeleri ezbere arıyor; farklı yere koymak "özgün" değil,
 * yalnızca yavaş olurdu.
 *
 * İKİ AYRI davranış var ve karıştırılmamalı:
 *
 *   masaüstü — çubuk akışın PARÇASI (`md:static`). Daraltıldığında genişliği
 *              animasyonla 68 piksele iner, içerik yanına yayılır. Üstüne
 *              binmediği için karartma da yok.
 *   mobil    — çubuk içeriğin ÜSTÜNE gelir (`fixed`), arkasında karartma
 *              vardır ve dışarı tıklayınca kapanır. Dar ekranda yan yana iki
 *              sütun okunmaz hâle gelirdi.
 *
 * Geçmiş listesi yalnızca giriş yapmış kullanıcıya ait (bkz. useSessionHistory).
 * ---------------------------------------------------------------------------
 */

interface ChatSidebarProps {
  sessions: SessionSummary[];
  /**
   * Geçmiş sunucudan OKUNAMADI mı?
   *
   * Boş listeden ayrı bir bayrak: ikisi aynı ekrana düştüğünde bir arıza veri
   * kaybı gibi görünüyor (bkz. components/chat/useSessionHistory.ts).
   */
  historyFailed?: boolean;
  /** Şu an açık olan oturum; listede vurgulanır. */
  activeId: string | null;
  user: AuthUser | null;
  /** Mobilde çekmece açık mı? */
  isOpen: boolean;
  /** Masaüstünde daraltılmış mı? */
  isCollapsed: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** Mobil çekmeceyi kapatır. */
  onClose: () => void;
  /** Mobil çekmeceyi açar — sol kenardan sürükleme jesti için. */
  onOpen?: () => void;
  /** Masaüstü daraltmasını değiştirir. */
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  /** Kullanıcının katmanı — arama hakkı göstergesi için. */
  tier: UserTier;
  /** Sunucudan gelen güncel sayaç; ilk turdan önce null. */
  quota?: { used: number; limit: number; window: "lifetime" | "daily" } | null;
  /**
   * Geri bildirim penceresini açar. YALNIZCA MOBİLDE çiziliyor: masaüstünde
   * aynı işi ekranın sağ altındaki yüzen düğme görüyor (bkz. FeedbackDialog).
   * Mobilde o düğme kaldırıldı çünkü giriş kutusunun ve son mesajın üstüne
   * biniyordu.
   */
  onOpenFeedback?: () => void;
  /** Başlığı değiştirir. Hata fırlatırsa satırda gösterilir. */
  onRename: (id: string, title: string) => Promise<void>;
  onTogglePin: (id: string, isPinned: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /**
   * Paylaşım bağlantısı üretir ve URL'i döndürür; başarısızsa null.
   *
   * Panoya kopyalama BURADA yapılıyor, çağıranda değil: `navigator.clipboard`
   * yalnızca kullanıcı hareketinin ardından çalışıyor ve o hareket bu menüdeki
   * tıklama. Kopyalamayı üst katmana taşımak, araya giren `await` yüzünden
   * tarayıcının izni reddetmesine yol açardı.
   */
  onShare: (id: string) => Promise<string | null>;
  /** Paylaşımı geri alır; daha önce gönderilmiş bağlantılar ölür. */
  onUnshare: (id: string) => Promise<void>;
}

/** Açık menünün kimliği ve ekrandaki çıpası. */
interface OpenMenu {
  id: string;
  isPinned: boolean;
  /** Sohbet şu an paylaşıma açık mı — menü buna göre değişiyor. */
  isShared: boolean;
  /** Menünün sağ üst köşesinin görünüm alanı koordinatları. */
  right: number;
  top: number;
}

/**
 * Menü kutusunun yaklaşık yüksekliği — alta sığmazsa yukarı açmak için.
 *
 * Paylaşılmış sohbette bir satır fazla ("Paylaşımı kaldır"); ölçü en yüksek
 * hâle göre alınıyor. Düşük tutulsaydı menü ekranın altına taşar ve son
 * seçenek tıklanamaz kalırdı.
 */
const MENU_HEIGHT_PX = 176;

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
  historyFailed = false,
  activeId,
  user,
  isOpen,
  isCollapsed,
  onSelect,
  onNew,
  onClose,
  onOpen,
  onToggleCollapse,
  onOpenSettings,
  tier,
  quota,
  onRename,
  onTogglePin,
  onDelete,
  onShare,
  onUnshare,
}: ChatSidebarProps) {
  const [query, setQuery] = useState("");

  /** Açık üç nokta menüsü; hiçbiri açık değilse null. */
  const [menu, setMenu] = useState<OpenMenu | null>(null);

  /** Yeniden adlandırılan satır ve düzenlenen metin. */
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  /** Silme onayı bekleyen satır. */
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  /** İstek uçuşta olan satır — düğmeler kilitlenir. */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Bağlantısı az önce panoya kopyalanan sohbet — kısa süreli onay için. */
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);

  /** Sürükleme jesti bu iki öğeye doğrudan stil yazıyor (bkz. useDrawerDrag). */
  const asideRef = useRef<HTMLElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const ac = useCallback(() => onOpen?.(), [onOpen]);

  useDrawerDrag({ asideRef, overlayRef, isOpen, onOpen: ac, onClose });

  /**
   * Menü DIŞARIYA tıklanınca, Escape'e basılınca ve liste kaydırılınca kapanır.
   *
   * Kaydırma da şart: menü `position: fixed` ile çiziliyor (aşağıdaki portal
   * notu), yani liste kayarken çıpasının peşinden gitmiyor — ekranda asılı
   * kalırdı.
   *
   * `pointerdown` kullanılıyor, `click` değil: tıklama olayı düğmenin kendi
   * işleyicisinden SONRA geliyor ve menü daha açılmadan kapanıyordu.
   */
  useEffect(() => {
    if (!menu) return;

    const kapat = () => setMenu(null);

    const disariTiklama = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      kapat();
    };

    const tusa = (event: KeyboardEvent) => {
      if (event.key === "Escape") kapat();
    };

    document.addEventListener("pointerdown", disariTiklama);
    document.addEventListener("keydown", tusa);
    // `true`: kaydırma olayı köpürmez, yakalama evresinde dinlenmeli.
    window.addEventListener("scroll", kapat, true);
    window.addEventListener("resize", kapat);

    return () => {
      document.removeEventListener("pointerdown", disariTiklama);
      document.removeEventListener("keydown", tusa);
      window.removeEventListener("scroll", kapat, true);
      window.removeEventListener("resize", kapat);
    };
  }, [menu]);

  /** Eylemi çalıştırır, satırı kilitler ve hatayı yakalar. */
  async function calistir(id: string, is: () => Promise<void>) {
    setBusyId(id);
    setActionError(null);

    try {
      await is();
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "İşlem tamamlanamadı.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function renameyiBaslat(session: SessionSummary) {
    setMenu(null);
    setConfirmingId(null);
    setRenamingId(session.id);
    setDraft(session.title);
  }

  async function renameyiKaydet(id: string) {
    const temiz = draft.trim();
    setRenamingId(null);

    // Boş ya da değişmemiş ad için sunucuya gitmenin anlamı yok.
    const oncekiBaslik = sessions.find((s) => s.id === id)?.title;
    if (!temiz || temiz === oncekiBaslik) return;

    await calistir(id, () => onRename(id, temiz));
  }

  /** Daraltılmışken logonun üstünde miyiz? Genişletme oku buna göre beliriyor. */
  const [isLogoHovered, setLogoHovered] = useState(false);

  /**
   * Geçmiş bölümü açık mı?
   *
   * Varsayılan AÇIK: kullanıcı çubuğu sohbetlerini görmek için açıyor; kapalı
   * başlamak, en çok istenen içeriği bir tık arkasına koymak olurdu.
   *
   * Tercih KALICI DEĞİL — sayfa yenilenince yeniden açılıyor. `useSidebarCollapsed`
   * gibi saklanmadı: çubuğun daraltılması bir ÇALIŞMA DÜZENİ tercihi (kullanıcı
   * ekranını genişletiyor), buradaki kapatma ise anlık bir ayıklama hareketi —
   * uzun listede aşağıdaki saklama notunu görmek için bir defalığına toplamak
   * gibi. Kalıcı olsaydı bir kez kapatan kullanıcı, sonraki ziyaretinde
   * sohbetleri hiç göremediği için listeyi kaybettiğini sanabilirdi.
   */
  const [isHistoryOpen, setHistoryOpen] = useState(true);

  const isSignedIn = user !== null;

  /**
   * Arama İSTEMCİDE yapılır: liste zaten en fazla 50 satır ve tamamı elimizde.
   * Sunucuya sormak her tuş vuruşunda bir istek demek olurdu — hem gereksiz
   * hem de yazarken takılan bir arama kutusu.
   */
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("tr-TR");
    if (!needle) return sessions;

    return sessions.filter((session) =>
      session.title.toLocaleLowerCase("tr-TR").includes(needle),
    );
  }, [sessions, query]);

  return (
    <>
      {/*
        Mobil karartma. `md:hidden` şart: masaüstünde çubuk içeriğin üstüne
        binmiyor, dolayısıyla karartılacak bir şey de yok.
      */}
      <div
        ref={overlayRef}
        onClick={onClose}
        aria-hidden
        className={cn(
          "fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] md:hidden",
          /**
           * Karartma çubukla AYNI eğriyi ve AYNI süreyi kullanıyor. Farklı
           * olsalardı ikisi ayrı ayrı hareket ediyormuş gibi görünür, tek bir
           * yüzeyin açıldığı hissi kaybolurdu.
           */
          "transition-opacity ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          isOpen ? "opacity-100 duration-[340ms]" : "pointer-events-none opacity-0 duration-[220ms]",
        )}
      />

      <aside
        ref={asideRef}
        aria-label="Sohbetler"
        /** Masaüstü genişliği bu öznitelikten sürülüyor — bkz. globals.css. */
        data-sidebar={isCollapsed ? "collapsed" : "expanded"}
        /**
         * Açılış ve kapanış süreleri farklı ve geçiş CSS'te tanımlı; hangi
         * sürenin geçerli olacağını bu öznitelik seçiyor (bkz. globals.css).
         * Tailwind sınıfıyla yapılamıyor: oradaki kural öznitelik seçicisi
         * tarafından eziliyor.
         */
        data-open={isOpen ? "true" : "false"}
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-surface",
          "md:static md:translate-x-0",
          /**
           * GEÇİŞ BURADA DEĞİL, `globals.css` İÇİNDE — ve bu bir tercih değil
           * zorunluluk: oradaki `aside[data-sidebar]` kuralı öznitelik seçicisi
           * olduğu için buraya yazılan her `transition-*` sınıfını eziyor.
           * Bir dönem burada duruyorlardı ve hiçbir etkileri yoktu; çekmece
           * kayarak değil anında beliriyordu (bkz. globals.css'teki not).
           *
           * Burada yalnızca KONUM kalıyor — o `transform` yazıyor ve eziliyor
           * değil, geçişi CSS tarafındaki kural sürüyor.
           */
          isOpen ? "translate-x-0" : "-translate-x-full",
          /**
           * GÖLGE YALNIZCA MOBİLDE VE YALNIZCA AÇIKKEN (`max-md:` + koşul).
           *
           * Mobilde çubuk içeriğin ÜSTÜNE biniyor; gölge o katman farkını
           * gözle görünür kılıyor — karartma "arkada bir şey var" der, gölge
           * "bu onun önünde" der. Masaüstünde çubuk akışın parçası, orada
           * gölge yanlış bir derinlik iddiası olurdu.
           *
           * Kapalıyken de kaldırılıyor: ekran dışındaki bir panelin gölgesi
           * kenardan sızabiliyor.
           */
          isOpen && "max-md:shadow-2xl max-md:shadow-black/40",
          /**
           * Mobilde daima tam genişlik; daraltma yalnızca masaüstü kavramı.
           *
           * Genişlik BREAKPOINT'E GÖRE AYRIŞTIRILDI (`max-md:` + `md:`), aynı
           * özelliği iki kural yazmıyor. Önce `w-72` + `md:w-16` denendi ve
           * çalışmadı: iki sınıf da `width` yazıyor, ikisi de tek sınıflık
           * seçici ve medya sorgusu özgüllük eklemediği için `w-72` galip
           * geliyordu — sınıf DOM'da görünüyor ama hiçbir etkisi yok, teşhisi
           * en zor hata türü.
           *
           * Daraltılmış genişlik ölçekten (`w-16`, 64 piksel); keyfi değer
           * (`w-[68px]`) hiç üretilmedi.
           *
           * ŞU ANKİ HÂL: sabit genişlik. Daraltma HENÜZ ÇALIŞMIYOR ve bu
           * bilinen bir eksik — `globals.css`'e eklenen `aside[data-sidebar]`
           * kuralı tarayıcıya hiç ulaşmıyor (elemanda tek bir genişlik kuralı
           * bile uygulanmıyor, ölçüldü). Sebep bulunana kadar sınıf burada
           * duruyor: daraltma özelliğinin eksik olması, çubuğun içeriğine
           * göre 64 piksele büzülmesinden iyi.
           *
           * `data-sidebar` özniteliği yerinde bırakıldı; kural çalışır hâle
           * geldiğinde tek satırlık bir değişiklikle devreye girecek.
           */
          "w-72",
        )}
      >
        {/* --- Marka + daraltma --- */}
        <div
          className={cn(
            "flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3",
            // Daraltılmışken logo + düğme dar satıra sığsın diye dolgu azalır.
            isCollapsed && "md:gap-1 md:px-1.5",
          )}
        >
          {/*
            DARALTILMIŞ MASAÜSTÜ: logonun kendisi kontrol.

            Ayrı bir düğme yok — üzerine gelindiğinde (ya da klavyeyle
            odaklanıldığında) logo silinip genişletme oku aynı karede beliriyor.
            Sebebi 64 piksellik satır: logo + düğme yan yana konduğunda ikisi de
            sıkışıyor ve çubuk "iki küçük ikon" gibi görünüyordu. Üst üste
            koymak hem yeri boşaltıyor hem de logoyu tıklanabilir yapıyor —
            zaten kullanıcının ilk deneyeceği yer orası.

            `group-focus-within`: klavyeyle gezen kullanıcı fareyle aynı şeyi
            görüyor. Yalnızca `group-hover` olsaydı düğme klavyeye görünmezdi.
          */}
          {isCollapsed && (
            /**
             * LOGONUN KENDİSİ düğme — üstüne bindirilmiş ikinci bir katman
             * değil.
             *
             * Böyle kurulmasının sebebi dayanıklılık: görsel değişim (logo →
             * ok) çalışmasa bile TIKLAMA her hâlükârda çubuğu açıyor.
             * Görünürlüğü ayrı bir katmana bağlayan kurgu, o katman bir
             * sebeple görünmezse kullanıcıyı tıklanacak hiçbir şeyi olmayan
             * bir logoyla baş başa bırakırdı.
             *
             * Değişim CSS `group-hover` ile DEĞİL React durumuyla sürülüyor:
             * bu projede bazı Tailwind varyantları üretilmiyor, sınıf DOM'a
             * yazılıyor ama karşılığında CSS kuralı olmuyor (aynı tuzağa kenar
             * çubuğu genişliğinde de düşülmüştü). Satır içi stil bu
             * belirsizlikten bağımsız.
             */
            <button
              type="button"
              onClick={onToggleCollapse}
              onMouseEnter={() => setLogoHovered(true)}
              onMouseLeave={() => setLogoHovered(false)}
              onFocus={() => setLogoHovered(true)}
              onBlur={() => setLogoHovered(false)}
              aria-label="Kenar çubuğunu genişlet"
              title="Genişlet"
              className={cn(
                "relative mx-auto hidden size-9 shrink-0 rounded-lg md:block",
                "text-muted transition-colors hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <span
                className="absolute inset-0 flex items-center justify-center transition-opacity duration-150"
                style={{ opacity: isLogoHovered ? 0 : 1 }}
              >
                <Logo size={24} />
              </span>

              <span
                className="absolute inset-0 flex items-center justify-center transition-opacity duration-150"
                style={{ opacity: isLogoHovered ? 1 : 0 }}
              >
                <PanelLeftOpen className="size-4" aria-hidden />
              </span>
            </button>
          )}

          {/*
            NORMAL DÜZEN: mobilde her zaman, masaüstünde yalnızca genişken.
            Mobilde çubuk çekmece olarak tam genişlikte açıldığı için orada
            daraltma diye bir kavram yok.
          */}
          <div
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2.5",
              isCollapsed && "md:hidden",
            )}
          >
            <Logo size={24} className="shrink-0" />

            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              BioMatch
            </span>

            {/* Masaüstü: daralt */}
            {!isCollapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Kenar çubuğunu daralt"
                title="Daralt"
                className="hidden shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground md:block"
              >
                <PanelLeftClose className="size-4" aria-hidden />
              </button>
            )}

            {/* Mobil: çekmeceyi kapat */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Menüyü kapat"
              // 28px'lik kapatma düğmesi parmakla ıskalanıyordu; mobilde 40px.
              className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground md:hidden"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* --- Eylemler --- */}
        <div className={cn("flex flex-col gap-1.5 p-2", isCollapsed && "md:items-center")}>
          <button
            type="button"
            onClick={onNew}
            title="Yeni sohbet"
            className={cn(
              "group flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5",
              "text-sm font-medium transition-all duration-200",
              "hover:border-brand/50 hover:bg-brand/5 hover:text-brand",
              isCollapsed && "md:size-10 md:justify-center md:px-0",
            )}
          >
            <Plus
              className="size-4 shrink-0 transition-transform duration-200 group-hover:rotate-90"
              aria-hidden
            />
            {!isCollapsed && <span className="truncate">Yeni sohbet</span>}
          </button>

          {/*
            DARALTILMIŞKEN arama, kutu değil SİMGE. Tıklayınca çubuk açılıyor
            ve asıl arama kutusu ortaya çıkıyor.

            Dar çubuğa çalışan bir arama kutusu sığdırmaya çalışmak yanlış
            olurdu: 64 piksele yazı yazılamaz. Simge, kullanıcıyı aramanın
            mümkün olduğu duruma götüren bir kısayol.
          */}
          {isCollapsed && isSignedIn && sessions.length > 0 && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Sohbetlerde ara"
              title="Sohbetlerde ara"
              className="hidden size-10 items-center justify-center rounded-xl border border-border text-muted transition-colors hover:border-brand/50 hover:bg-brand/5 hover:text-brand md:flex"
            >
              <Search className="size-4" aria-hidden />
            </button>
          )}

          {/*
            Arama kutusu yalnızca aranacak bir şey varken gösteriliyor.
            Boş listenin üstünde arama kutusu, kullanıcıya olmayan bir yetenek
            vaat etmek olurdu.
          */}
          {!isCollapsed && isSignedIn && sessions.length > 0 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Sohbetlerde ara"
                aria-label="Sohbetlerde ara"
                className={cn(
                  "w-full rounded-xl border border-transparent bg-background py-2 pl-8.5 pr-3",
                  "text-sm placeholder:text-muted",
                  "transition-colors focus:border-brand/50 focus:outline-none",
                )}
              />
            </div>
          )}
        </div>

        {/* --- Geçmiş --- */}
        {/*
          BÖLÜM BAŞLIĞI — kaydırma alanının DIŞINDA.

          İçine konsaydı liste aşağı kaydırıldığında başlık da yukarı kaçardı;
          bölümü kapatmak isteyen kullanıcının önce başa dönmesi gerekirdi.
          Dışarıda durunca sabit kalıyor ve `shrink-0` sayesinde liste
          uzadığında ezilmiyor.

          Daraltılmış çubukta gösterilmiyor: 64 piksele "Sohbetler" yazısı
          sığmaz ve altındaki liste zaten çizilmiyor.
        */}
        {!isCollapsed && (
          <div className="shrink-0 px-2 pt-1">
            <button
              type="button"
              onClick={() => setHistoryOpen((previous) => !previous)}
              /**
               * `aria-expanded` + `aria-controls`: ekran okuyucu hem durumu
               * ("genişletilmiş") hem de neyi kontrol ettiğini duyuruyor.
               * Yalnızca ok ikonunu döndürmek, göremeyene hiçbir şey söylemez.
               */
              aria-expanded={isHistoryOpen}
              aria-controls="sidebar-history"
              className={cn(
                "flex w-full items-center gap-1 rounded-lg px-2.5 py-1.5",
                "text-xs font-medium text-muted transition-colors",
                "hover:bg-surface-muted hover:text-foreground",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
              )}
            >
              <span>Sohbetler</span>
              {/*
                Dönme SATIR İÇİ STİLLE, `-rotate-90` sınıfıyla DEĞİL.

                Sınıf denendi ve çalışmadı: DOM'a yazılıyor ama karşılığında
                hiçbir CSS kuralı üretilmiyor (`rotate` hesaplanan değeri
                `0deg` kalıyor, ölçüldü). Bu projede bazı Tailwind varyantları
                bu şekilde düşüyor — kenar çubuğu genişliğinde ve logo/ok
                değişiminde de aynı tuzağa düşülmüştü. Satır içi stil bu
                belirsizlikten bağımsız.
              */}
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none"
                // Kapalıyken ok sola bakar: "açılacak içerik var" işareti.
                style={{
                  transform: isHistoryOpen ? undefined : "rotate(-90deg)",
                }}
                aria-hidden
              />
            </button>
          </div>
        )}

        <div
          id="sidebar-history"
          className={cn(
            "scrollbar-thin min-h-0 overflow-y-auto px-2 pb-2",
            /**
             * Kapalıyken `hidden`: yalnızca görünmez yapmak yetmez, `flex-1`
             * ile alanı kaplamaya devam eder ve altındaki saklama notu ile
             * hesap satırı yerinde çakılı kalırdı. `hidden` düzenden tamamen
             * çıkarıyor, böylece bölüm kapandığında alttakiler gerçekten
             * yukarı toplanıyor.
             */
            isHistoryOpen || isCollapsed ? "flex-1" : "hidden",
          )}
        >
          {isCollapsed ? null : !isSignedIn ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Misafir olarak geziyorsun; sohbetlerin kaydedilmiyor. Google ile
              giriş yaparsan konuşmaların burada birikir.
            </p>
          ) : historyFailed ? (
            /*
              ARIZA, BOŞLUK DEĞİL. Kullanıcı "sohbetlerim silinmiş" sanmasın:
              burada veri kaybı olmadığı açıkça söyleniyor.
            */
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Sohbet geçmişi şu anda okunamıyor. Sohbetlerin duruyor — sayfayı
              yenilemeyi dene.
            </p>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Henüz sohbet yok. Bir ürün araman yeterli — sohbetler burada
              görünecek.
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              &ldquo;{query}&rdquo; ile eşleşen sohbet yok.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((session) => {
                const isBusy = busyId === session.id;

                /* --- Yeniden adlandırma: satır bir girdiye dönüşür --- */
                if (renamingId === session.id) {
                  return (
                    <li key={session.id}>
                      <input
                        autoFocus
                        value={draft}
                        maxLength={80}
                        onChange={(event) => setDraft(event.target.value)}
                        /**
                         * Odak kaybı KAYDEDER, iptal etmez: kullanıcı yazdıktan
                         * sonra başka yere tıkladığında emeğinin silinmesi
                         * beklenmedik olurdu. Vazgeçmenin yolu Escape.
                         */
                        onBlur={() => void renameyiKaydet(session.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void renameyiKaydet(session.id);
                          } else if (event.key === "Escape") {
                            event.preventDefault();
                            setRenamingId(null);
                          }
                        }}
                        aria-label="Sohbet adı"
                        className={cn(
                          "w-full rounded-xl border border-brand/50 bg-background px-2.5 py-2",
                          "text-sm focus:outline-none",
                        )}
                      />
                    </li>
                  );
                }

                /* --- Silme onayı: satır soruya dönüşür --- */
                if (confirmingId === session.id) {
                  return (
                    <li
                      key={session.id}
                      className="rounded-xl border border-red-500/30 bg-red-500/5 px-2.5 py-2"
                    >
                      <p className="truncate text-xs">
                        &ldquo;{session.title}&rdquo; silinsin mi?
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Mesajlarıyla birlikte kalıcı olarak silinir.
                      </p>
                      <div className="mt-2 flex gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void calistir(session.id, async () => {
                              await onDelete(session.id);
                              setConfirmingId(null);
                            })
                          }
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                        >
                          {isBusy ? "Siliniyor…" : "Sil"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmingId(null)}
                          className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-surface-muted disabled:opacity-60"
                        >
                          Vazgeç
                        </button>
                      </div>
                    </li>
                  );
                }

                /* --- Normal satır --- */
                return (
                  <li key={session.id} className="group/row relative">
                    <button
                      type="button"
                      onClick={() => onSelect(session.id)}
                      aria-current={session.id === activeId ? "true" : undefined}
                      className={cn(
                        "flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left",
                        "transition-colors duration-150",
                        // Sağdaki üç nokta düğmesine yer: metin altına girmesin.
                        "pr-9",
                        session.id === activeId
                          ? "bg-brand/10 text-brand"
                          : "hover:bg-surface-muted",
                      )}
                    >
                      {/*
                        Jenerik konuşma balonu yerine markanın kendi işareti.
                        Soluklaştırma YOK: işaret kendi gradyanını taşıyor ve
                        `opacity` onu griye çekip marka rengini öldürüyordu.
                      */}
                      <ChatMark className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          {session.isPinned ? (
                            <Pin
                              className="size-3 shrink-0 text-brand"
                              aria-label="Sabitlenmiş"
                            />
                          ) : null}
                          <span className="min-w-0 flex-1 truncate text-sm">
                            {session.title}
                          </span>
                        </span>
                        <span className="block text-[11px] text-muted">
                          {relativeTime(session.updatedAt)}
                        </span>
                      </span>
                    </button>

                    {/*
                      ÜÇ NOKTA. Satır düğmesinin İÇİNDE değil YANINDA: iç içe
                      düğme geçersiz HTML ve tıklama ikisini birden tetiklerdi.

                      Görünürlük: fareyle üstüne gelince, klavyeyle odaklanınca
                      ve menüsü açıkken. Yalnızca `group-hover` olsaydı klavye
                      kullanıcısı bu menüye hiç ulaşamazdı.
                    */}
                    <button
                      type="button"
                      onClick={(event) => {
                        const kutu = event.currentTarget.getBoundingClientRect();
                        setConfirmingId(null);
                        setMenu((acik) =>
                          acik?.id === session.id
                            ? null
                            : {
                                id: session.id,
                                isPinned: session.isPinned,
                                isShared: session.isShared,
                                right: kutu.right,
                                top: kutu.bottom + 4,
                              },
                        );
                      }}
                      aria-label={`${session.title} için seçenekler`}
                      aria-haspopup="menu"
                      aria-expanded={menu?.id === session.id}
                      disabled={isBusy}
                      className={cn(
                        "absolute right-1 top-1.5 rounded-lg p-1.5 text-muted transition-opacity",
                        "hover:bg-surface-muted hover:text-foreground",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        /**
                         * MOBİLDE HER ZAMAN GÖRÜNÜR, masaüstünde `hover` ile.
                         *
                         * Eskiden yalnızca `group-hover/row` vardı ve dokunmatik
                         * cihazda hover diye bir durum YOK: düğme görünmez
                         * kalıyordu. Var olduğunu bilen kullanıcı körlemesine
                         * dokunup açabiliyordu — yani düğme çalışıyordu ama
                         * keşfedilemiyordu.
                         *
                         * Eşik `md:`: kenar çubuğunun çekmece olmaktan çıkıp
                         * akışa girdiği genişlikle aynı. Altında parmak var,
                         * üstünde imleç.
                         */
                        "opacity-100 md:opacity-0 md:group-hover/row:opacity-100",
                        "focus-visible:opacity-100",
                        menu?.id === session.id && "opacity-100",
                      )}
                    >
                      <MoreVertical className="size-4" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {actionError ? (
            <p role="alert" className="px-2 py-2 text-[11px] text-red-500">
              {actionError}
            </p>
          ) : null}
        </div>

        {/*
          Bölüm kapalıyken boşluğu DOLDURAN ara katman.

          Liste `hidden` olduğu anda esneyen tek eleman ortadan kalkıyor ve
          saklama notu ile hesap satırı yukarı toplanıyordu — çubuğun altında
          335 piksel boş alan kalıyordu (ölçüldü). Hesap satırının yeri
          kullanıcının ezberinde ve bir bölümü kapatmak onu ekranın ortasına
          taşımamalı.
        */}
        {!isCollapsed && !isHistoryOpen && <div className="flex-1" aria-hidden />}

        {/*
          --- Arama hakkı ---
          Saklama notunun ÜSTÜNDE: ikisi de "hesabının durumu" bilgisi ama
          kullanıcının sık baktığı sayı bu, o yüzden daha yukarıda.
          Daraltılmış çubukta gizli — orada metin için yer yok.
        */}
        {!isCollapsed && <QuotaMeter tier={tier} quota={quota} />}

        {/* --- Saklama notu --- */}
        {!isCollapsed && (
          <p className="border-t border-border px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            {isSignedIn
              ? "Sohbetler hesabına kaydedilir; hangi cihazdan girersen gir aynı listeyi görürsün. "
              : "Giriş yaparsan sohbetlerin hesabına kaydedilir. "}
            <strong className="font-medium">
              {CHAT_RETENTION_DAYS} gün sonra otomatik silinir.
            </strong>
          </p>
        )}

        {/* --- Hesap (en altta) --- */}
        <SidebarAccount
          user={user}
          isCollapsed={isCollapsed}
          onOpenSettings={onOpenSettings}
        />
      </aside>

      {/*
        --- Üç nokta menüsü ---
        PORTAL ile `body`'ye çiziliyor ve `position: fixed` kullanıyor. İkisi de
        zorunlu:

          • Menü listenin içinde kalsaydı `overflow-y-auto` olan kap onu
            KIRPARDI — son satırların menüsü yarım görünürdü.
          • Sadece `fixed` de yetmezdi: `<aside>` üzerinde `translate` var ve
            dönüşüm uygulanmış bir ata, `fixed` torunları için kapsayıcı blok
            oluşturur. Menü o zaman görünüm alanına değil çubuğa göre
            konumlanırdı.

        Yükseklik sabiti ile alta sığmayan menü yukarı açılıyor; ekranın
        altındaki satırlarda menü görünüm alanının dışına taşmıyor.
      */}
      {menu && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{
                position: "fixed",
                left: menu.right,
                top:
                  menu.top + MENU_HEIGHT_PX > window.innerHeight
                    ? Math.max(8, menu.top - MENU_HEIGHT_PX - 40)
                    : menu.top,
                transform: "translateX(-100%)",
              }}
              className="z-50 w-52 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  void calistir(menu.id, () =>
                    onTogglePin(menu.id, !menu.isPinned),
                  );
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted"
              >
                {menu.isPinned ? (
                  <PinOff className="size-4 shrink-0 text-muted" aria-hidden />
                ) : (
                  <Pin className="size-4 shrink-0 text-muted" aria-hidden />
                )}
                {menu.isPinned ? "Sabitlemeyi kaldır" : "Sabitle"}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const id = menu.id;

                  /**
                   * Menü HEMEN kapatılmıyor: kapatsaydık "Bağlantı kopyalandı"
                   * onayı hiç görünmezdi ve kullanıcı kopyalandığından emin
                   * olamazdı. Kısa bir onaydan sonra kendisi kapanıyor.
                   */
                  void calistir(id, async () => {
                    const url = await onShare(id);
                    if (!url) throw new Error("Paylaşım bağlantısı alınamadı.");

                    /**
                     * Pano yazımı BAŞARISIZ OLABİLİR: izin reddedilmiş ya da
                     * sayfa güvenli bağlamda değil olabilir. Sessizce geçmek,
                     * kullanıcının kopyalandığını sanıp boş yapıştırması demek;
                     * bu yüzden hata olarak yüzeye çıkıyor.
                     */
                    await navigator.clipboard.writeText(url);
                    setCopiedId(id);

                    window.setTimeout(() => {
                      setCopiedId(null);
                      setMenu(null);
                    }, 1400);
                  });
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted"
              >
                {copiedId === menu.id ? (
                  <Check className="size-4 shrink-0 text-brand" aria-hidden />
                ) : (
                  <Link2 className="size-4 shrink-0 text-muted" aria-hidden />
                )}
                {copiedId === menu.id
                  ? "Bağlantı kopyalandı"
                  : menu.isShared
                    ? "Bağlantıyı kopyala"
                    : "Paylaş"}
              </button>

              {/*
                "Paylaşımı kaldır" YALNIZCA paylaşılmış sohbette görünüyor.
                Her sohbette dursaydı, hiç paylaşılmamış bir sohbette de
                tıklanabilir olurdu ve kullanıcı ortada olmayan bir şeyi
                kaldırdığını sanırdı.
              */}
              {menu.isShared ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const id = menu.id;
                    setMenu(null);
                    void calistir(id, () => onUnshare(id));
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted"
                >
                  <Link2Off className="size-4 shrink-0 text-muted" aria-hidden />
                  Paylaşımı kaldır
                </button>
              ) : null}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const session = sessions.find((s) => s.id === menu.id);
                  if (session) renameyiBaslat(session);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted"
              >
                <Pencil className="size-4 shrink-0 text-muted" aria-hidden />
                Yeniden adlandır
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  /**
                   * Silme MENÜDEN yapılmıyor, satırda onay soruluyor. Tek
                   * tıkla silinen bir sohbet geri getirilemez; onay ekranı
                   * kullanıcının yanlış satıra bastığını fark etmesi için.
                   */
                  setConfirmingId(menu.id);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-red-500 transition-colors hover:bg-red-500/10"
              >
                <Trash2 className="size-4 shrink-0" aria-hidden />
                Sil
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
