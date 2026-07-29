"use client";

import { LogIn, Settings } from "lucide-react";

import { cn } from "@/lib/utils";

import type { AuthUser } from "./AuthButton";
import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";

/**
 * ---------------------------------------------------------------------------
 * Kenar çubuğunun ALT bloğu — hesap
 * ---------------------------------------------------------------------------
 * Hesap başlıktan buraya taşındı. Sebep alışkanlık: bu arayüz türünde hesap
 * her zaman sol altta duruyor ve kullanıcı oraya bakıyor. Başlıkta durduğunda
 * tema düğmesi, aşama göstergesi ve giriş düğmesi aynı köşede sıkışıyordu.
 *
 * Daraltılmış kenar çubuğunda yalnızca avatar kalıyor; ad ve çıkış düğmesi
 * gizleniyor. Genişlik animasyonu sırasında metnin taşmaması için sarmalayıcıda
 * `overflow-hidden` var.
 * ---------------------------------------------------------------------------
 */

interface SidebarAccountProps {
  user: AuthUser | null;
  /** Daraltılmış modda yalnızca simge gösterilir. */
  isCollapsed: boolean;
  onOpenSettings: () => void;
}

export function SidebarAccount({
  user,
  isCollapsed,
  onOpenSettings,
}: SidebarAccountProps) {
  const { signIn, isPending } = useGoogleSignIn();

  if (!IS_AUTH_CONFIGURED) return null;

  if (!user) {
    return (
      <div
        className={cn(
          "flex gap-1 border-t border-border p-2",
          // Daraltılmışken yan yana sığmıyorlar; alt alta iniyorlar.
          isCollapsed ? "flex-col items-center" : "items-center",
        )}
      >
        <button
          type="button"
          onClick={signIn}
          disabled={isPending}
          title="Google ile giriş yap"
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-sm font-medium",
            "transition-colors hover:bg-surface-muted disabled:opacity-60",
            isCollapsed && "justify-center px-0",
          )}
        >
          <LogIn className="size-4 shrink-0 text-muted" aria-hidden />
          {!isCollapsed && (
            <span className="truncate">
              {isPending ? "Yönlendiriliyor…" : "Google ile giriş yap"}
            </span>
          )}
        </button>

        {/*
          Ayarlar misafire de açık (tema ve saklama bilgisi orada) ve
          DARALTILMIŞKEN DE görünür. Gizlendiğinde, çubuğu daraltmış bir
          misafirin ayarlara hiçbir yoldan ulaşamadığı bir durum doğuyordu.
        */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Ayarlar"
          title="Ayarlar"
          className="group shrink-0 rounded-lg p-2 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <Settings
            className="size-4 transition-transform duration-200 group-hover:rotate-45"
            aria-hidden
          />
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-border p-2">
      {/*
        Profil bloğunun TAMAMI bir düğme. Eskiden yalnızca köşedeki çıkış
        simgesi tıklanabilirdi; kullanıcı adına ya da avatara tıkladığında
        hiçbir şey olmuyordu. Bu arayüz türünde profil bloğu ayarların girişi
        sayılıyor ve tıklanmasını beklemek doğal — tepkisiz bırakmak "bozuk"
        hissi veriyordu.
      */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Ayarlar"
        title="Ayarlar"
        className={cn(
          "group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left",
          "transition-colors hover:bg-surface-muted",
          isCollapsed && "justify-center px-0",
        )}
      >
        {user.avatarUrl ? (
          /*
            `next/image` DEĞİL, düz `<img>`: Google'ın avatar host'unu izinli
            listeye eklemek gerekirdi ve sağlayıcı değiştiğinde avatar sessizce
            kırılırdı. 28 piksellik tek görsel için bu takas ters.
          */
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatarUrl}
            alt=""
            width={28}
            height={28}
            className="size-7 shrink-0 rounded-full"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand/15 text-xs font-semibold text-brand"
            aria-hidden
          >
            {user.name.trim().charAt(0).toLocaleUpperCase("tr-TR")}
          </span>
        )}

        {!isCollapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-sm">{user.name}</span>

            {/*
              Çıkış artık BURADA DEĞİL, ayarların içinde ve onay soruyor.
              Tek tıkla çıkış, yanlışlıkla basılması en kolay yıkıcı eylemdi —
              üstelik profil bloğunun köşesinde, ayarları açmak için tıklanan
              alanın hemen yanında duruyordu.
            */}
            <Settings
              className="size-4 shrink-0 text-muted transition-transform duration-200 group-hover:rotate-45"
              aria-hidden
            />
          </>
        )}
      </button>
    </div>
  );
}
