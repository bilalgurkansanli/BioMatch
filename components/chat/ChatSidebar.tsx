"use client";

import { useMemo, useState } from "react";

import { PanelLeftClose, PanelLeftOpen, Plus, Search, X } from "lucide-react";

import { ChatMark } from "@/components/brand/ChatMark";
import { Logo } from "@/components/brand/Logo";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import type { SessionSummary } from "@/lib/chat/session-store";
import { cn } from "@/lib/utils";

import type { AuthUser } from "./AuthButton";
import { SidebarAccount } from "./SidebarAccount";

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
  /** Masaüstü daraltmasını değiştirir. */
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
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
  user,
  isOpen,
  isCollapsed,
  onSelect,
  onNew,
  onClose,
  onToggleCollapse,
  onOpenSettings,
}: ChatSidebarProps) {
  const [query, setQuery] = useState("");

  /** Daraltılmışken logonun üstünde miyiz? Genişletme oku buna göre beliriyor. */
  const [isLogoHovered, setLogoHovered] = useState(false);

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
        onClick={onClose}
        aria-hidden
        className={cn(
          "fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] md:hidden",
          "transition-opacity duration-300",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        aria-label="Sohbetler"
        /** Masaüstü genişliği bu öznitelikten sürülüyor — bkz. globals.css. */
        data-sidebar={isCollapsed ? "collapsed" : "expanded"}
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-surface",
          "md:static md:translate-x-0",
          /**
           * İki AYRI geçiş: mobilde konum (`translate`), masaüstünde genişlik.
           * `transition-[transform,width]` ikisini de kapsıyor; `duration-300`
           * ve `ease-out` göze yumuşak gelen, beklemeye zorlamayan aralık.
           */
          "transition-[transform,width] duration-300 ease-out",
          isOpen ? "translate-x-0" : "-translate-x-full",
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
              className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground md:hidden"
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
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {isCollapsed ? null : !isSignedIn ? (
            <p className="px-2 py-3 text-xs leading-relaxed text-muted">
              Misafir olarak geziyorsun; sohbetlerin kaydedilmiyor. Google ile
              giriş yaparsan konuşmaların burada birikir.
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
              {filtered.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(session.id)}
                    aria-current={session.id === activeId ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left",
                      "transition-colors duration-150",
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
    </>
  );
}
