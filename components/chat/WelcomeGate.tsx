"use client";

import { ArrowRight, History, Search, Sparkles } from "lucide-react";

import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import { TIER_LIMITS } from "@/lib/chat/tier";

import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";

/**
 * ---------------------------------------------------------------------------
 * Açılış ekranı — misafir mi, üye mi?
 * ---------------------------------------------------------------------------
 * Sohbetten ÖNCE çıkar ve iki seçeneğin ne getirip ne götürdüğünü söyler.
 *
 * Neden önce: misafirin tek araması var. Bunu ürün listesini gördükten sonra
 * öğrenmek, kullanıcıya "aslında giriş yapsaydın" demekten farksız — kararı
 * verecek an geçmiş olur. Kısıt, seçimden önce söylenirse kısıttır; sonra
 * söylenirse şikâyet konusu.
 *
 * Bir KAPI DEĞİL, bir çatal. "Misafir olarak devam et" tek tık ve hiçbir şey
 * istemiyor; zorunlu giriş, ürün bakmak isteyen kullanıcıyı kapıda kaybetmek
 * olurdu.
 * ---------------------------------------------------------------------------
 */

interface WelcomeGateProps {
  onContinueAsGuest: () => void;
}

const GUEST_SEARCHES = TIER_LIMITS.guest.searches;
const MEMBER_SEARCHES = TIER_LIMITS.member.searches;

export function WelcomeGate({ onContinueAsGuest }: WelcomeGateProps) {
  const { signIn, isPending } = useGoogleSignIn();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <span
            className="flex size-12 items-center justify-center rounded-2xl bg-brand text-brand-foreground"
            aria-hidden
          >
            <Sparkles className="size-6" />
          </span>

          <h1 className="mt-4 text-xl font-semibold">BioMatch</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Ne aradığını anlat, sana en uygun ürünleri fiyat/performans
            sırasına göre bulayım.
          </p>
        </div>

        <div className="mt-8 flex flex-col gap-3">
          {/*
            Giriş seçeneği ÖNCE geliyor ve vurgulu. Tavsiye edilen yol bu:
            daha çok hak, kaydedilen geçmiş. Sıralamayı tersine çevirmek,
            önerdiğimiz seçeneği ikinci sıraya koymak olurdu.
          */}
          {IS_AUTH_CONFIGURED ? (
            <button
              type="button"
              onClick={signIn}
              disabled={isPending}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-4 py-3 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              <GoogleMark />
              {isPending ? "Yönlendiriliyor…" : "Google ile Giriş Yap"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onContinueAsGuest}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium transition-colors hover:border-brand hover:text-brand"
          >
            Misafir olarak devam et
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>

        {/* --- Karşılaştırma --- */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Card
            title="Misafir"
            tone="muted"
            rows={[
              {
                icon: <Search className="size-3.5" aria-hidden />,
                text: `Toplam ${GUEST_SEARCHES} ürün araması`,
              },
              {
                icon: <History className="size-3.5" aria-hidden />,
                text: "Sohbet geçmişi tutulmaz",
              },
            ]}
          />

          <Card
            title="Google ile giriş"
            tone="brand"
            rows={[
              {
                icon: <Search className="size-3.5" aria-hidden />,
                text: `Günde ${MEMBER_SEARCHES} ürün araması`,
              },
              {
                icon: <History className="size-3.5" aria-hidden />,
                text: "Sohbetlerin kaydedilir",
              },
            ]}
          />
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
          Misafir olarak devam edersen sohbet geçmişin bulunmaz ve{" "}
          <strong className="font-medium text-foreground">
            yalnızca {GUEST_SEARCHES} kez
          </strong>{" "}
          ürün araması yapabilirsin — bu hak yenilenmez. Ürün listesini
          gördükten sonra devam etmek için giriş yapman gerekir. Kaydedilen
          sohbetler {CHAT_RETENTION_DAYS} gün sonra otomatik silinir.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface CardProps {
  title: string;
  tone: "muted" | "brand";
  rows: { icon: React.ReactNode; text: string }[];
}

function Card({ title, tone, rows }: CardProps) {
  return (
    <div
      className={
        tone === "brand"
          ? "rounded-xl border border-brand/40 bg-brand/5 p-3"
          : "rounded-xl border border-border bg-surface p-3"
      }
    >
      <p className="text-xs font-semibold">{title}</p>

      <ul className="mt-2 flex flex-col gap-1.5">
        {rows.map((row) => (
          <li
            key={row.text}
            className="flex items-start gap-2 text-[11px] leading-relaxed text-muted"
          >
            <span className="mt-0.5 shrink-0">{row.icon}</span>
            {row.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Google'ın markası SVG olarak GÖMÜLÜ, uzak bir görsel değil.
 *
 * Uzaktan çekilseydi hem üçüncü taraf bir isteğe (ve izlemeye) kapı açardı hem
 * de o adres değiştiğinde düğme sessizce ikonsuz kalırdı.
 */
function GoogleMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4 shrink-0"
      aria-hidden
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.06 12.25c0-.85-.08-1.67-.22-2.45H12v4.63h6.2a5.3 5.3 0 0 1-2.3 3.48v2.89h3.72c2.18-2 3.44-4.96 3.44-8.55Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.11 0 5.72-1.03 7.62-2.8l-3.72-2.88c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.02-6.45-4.74H1.7v2.98A11.5 11.5 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.55 14.68a6.9 6.9 0 0 1 0-4.4V7.3H1.7a11.5 11.5 0 0 0 0 10.36l3.85-2.98Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.69 0 3.21.58 4.4 1.72l3.3-3.3C17.72 1.24 15.11 0 12 0 7.5 0 3.62 2.58 1.7 6.34l3.85 2.98C6.46 6.6 9 4.75 12 4.75Z"
      />
    </svg>
  );
}
