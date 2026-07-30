"use client";

import { Settings } from "lucide-react";

import { GoogleMark } from "@/components/brand/GoogleMark";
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
      /**
       * ---------------------------------------------------------------------
       * MİSAFİR — giriş çağrısı
       * ---------------------------------------------------------------------
       * Bu blok bir kez yenilendi. Eski hâlinde giriş, zeminsiz ve kenarlıksız
       * bir metin satırıydı: ekranın en önemli eylemi, geçmiş listesindeki
       * sıradan bir satırdan ayırt edilemiyordu. Üç sorun birlikte duruyordu:
       *
       *   1. Düğme gibi GÖRÜNMÜYORDU — tıklanabilir olduğunu söyleyen hiçbir
       *      şey yoktu (ne kenarlık, ne zemin).
       *   2. Jenerik bir "içeri gir" oku taşıyordu. Oysa uygulamanın açılış
       *      ekranında aynı eylem Google'ın kendi işaretiyle çiziliyordu —
       *      aynı iş, iki farklı yüz.
       *   3. Yanındaki dişli ile YÜKSEKLİKLERİ FARKLIYDI (`py-2.5` ile `p-2`),
       *      satır bu yüzden eğri duruyordu.
       *
       * Şimdi: kenarlıklı, hafif marka tonlu bir düğme + aynı yükseklikte
       * dişli. Marka tonu (`bg-brand/5`, `border-brand/40`) uydurma değil,
       * açılış ekranındaki "Google ile giriş" kartının ve kota panelinin
       * kullandığı tonun aynısı.
       *
       * DOLU marka zemini (`bg-brand`) kullanılmadı: kenar çubuğu kalıcı kabuk,
       * her ekranda görünüyor. Orada duran dolu yeşil bir blok kısa sürede
       * bakılmayan bir gürültüye dönüşür ve sohbetteki gerçek marka
       * vurgularıyla (hızlı yanıtlar, F/P çubukları) yarışır. Açılış ekranında
       * dolu zemin doğru, çünkü orada tek karar o.
       * ---------------------------------------------------------------------
       */
      <div
        className={cn(
          "flex gap-1.5 border-t border-border p-2",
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
            /**
             * `h-9` her iki düğmede de aynı ve ikisini hizalayan şey bu.
             * Dolgudan (`py-*`) gelen yükseklik, iki farklı dolgu değeriyle
             * sessizce ayrışıyordu.
             */
            "flex h-9 items-center rounded-lg border border-brand/40 bg-brand/5",
            "text-sm font-medium text-foreground",
            "transition-colors hover:border-brand/70 hover:bg-brand/10",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            "disabled:opacity-60",
            isCollapsed
              ? "w-9 shrink-0 justify-center"
              : "min-w-0 flex-1 justify-center gap-2 px-3",
          )}
        >
          <GoogleMark />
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

          Kenarlık YOK ve bu bilinçli: iki düğme de çerçeveli olsaydı eşit
          ağırlıkta görünüp birbiriyle yarışırlardı. Giriş birincil eylem,
          ayarlar ikincil — fark yalnızca boyuttan değil, çerçevenin
          varlığından da okunuyor.
        */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Ayarlar"
          title="Ayarlar"
          className="group flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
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
