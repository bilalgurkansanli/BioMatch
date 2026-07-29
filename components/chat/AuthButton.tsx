"use client";

import { LogIn, LogOut } from "lucide-react";

import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";

/**
 * ---------------------------------------------------------------------------
 * Google ile giriş / çıkış
 * ---------------------------------------------------------------------------
 * Giriş İSTEĞE BAĞLI: sohbet anonim çalışır. Bu düğmenin tek vaadi geçmişin
 * cihazlar arası taşınması — o yüzden hiçbir yerde kapı olarak kullanılmıyor.
 * ---------------------------------------------------------------------------
 */

export interface AuthUser {
  name: string;
  avatarUrl: string | null;
}

interface AuthButtonProps {
  user: AuthUser | null;
}

export function AuthButton({ user }: AuthButtonProps) {
  const { signIn, isPending } = useGoogleSignIn();

  if (!IS_AUTH_CONFIGURED) return null;

  if (!user) {
    return (
      <button
        type="button"
        onClick={signIn}
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
      >
        <LogIn className="size-3.5" aria-hidden />
        Google ile giriş
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {user.avatarUrl ? (
        /*
          `next/image` DEĞİL, düz `<img>`.

          Optimizasyon için Google'ın avatar host'unu `next.config.ts` içindeki
          izinli listeye eklemek gerekirdi; sağlayıcı ya da host değiştiğinde
          avatar sessizce kırılırdı. 24 piksellik tek bir görsel için bu takas
          ters — kırılmayan basit çözüm tercih edildi.
        */
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.avatarUrl}
          alt=""
          width={24}
          height={24}
          className="size-6 rounded-full"
          referrerPolicy="no-referrer"
        />
      ) : null}

      <span className="hidden max-w-28 truncate text-xs text-muted sm:block">
        {user.name}
      </span>

      {/*
        Çıkış bir FORM: POST ile gider. Bağlantı olsaydı önden getirme (prefetch)
        ya da sayfadaki bir görsel isteği kullanıcıyı oturumdan atabilirdi.
      */}
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          aria-label="Çıkış yap"
          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-background hover:text-foreground"
        >
          <LogOut className="size-3.5" aria-hidden />
        </button>
      </form>
    </div>
  );
}
