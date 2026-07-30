import { User as UserIcon } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/types/chat";

import type { AuthUser } from "./AuthButton";
import { RecommendationView } from "./RecommendationView";

interface MessageBubbleProps {
  message: ChatMessage;
  /**
   * Giriş yapmış kullanıcı — YALNIZCA avatarı çizmek için.
   *
   * Misafirde null ve o durumda jenerik ikona düşülüyor. Bileşen bunun dışında
   * kullanıcıyla ilgili hiçbir şey bilmiyor; saf sunum kalıyor.
   */
  user?: AuthUser | null;
}

/**
 * Saat:dakika biçiminde kısa zaman damgası.
 *
 * `timeZone` bilerek sabitlenmiştir: sunucu UTC'de (örn. Vercel), kullanıcı
 * UTC+3'te olduğunda aynı ISO değeri iki farklı saat üretir ve React
 * hydration uyuşmazlığı verir.
 */
function formatTime(isoDate: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(new Date(isoDate));
}

/**
 * Tek bir sohbet mesajını çizer.
 *
 * Saf sunum bileşenidir. Üç görünüm üretebilir:
 *   1. Kullanıcı mesajı — sağa yaslı, marka renginde balon
 *   2. Asistan mesajı   — sola yaslı, yüzey renginde balon
 *   3. Tavsiye mesajı   — asistan balonunun altında ürün listesi
 *
 * Tavsiye listesinin NASIL çizildiği (kart ızgarası mı karşılaştırma tablosu mu)
 * buranın işi değil; `RecommendationView` kendi içinde çözüyor. Ayrım, balon
 * düzenini ürün gösteriminin ayrıntılarından ayırıyor.
 *
 * `SYSTEM` rolündeki mesajlar bağlamı yeniden kurmak için saklanır ama
 * kullanıcıya gösterilmez.
 */
export function MessageBubble({ message, user = null }: MessageBubbleProps) {
  if (message.role === "SYSTEM") {
    return null;
  }

  const isUser = message.role === "USER";
  const recommendations = message.recommendations ?? [];

  /** Boş dizge de "yok" sayılır: Google bazı hesaplarda alanı boş döndürüyor. */
  const avatarUrl = user?.avatarUrl?.trim() ? user.avatarUrl : null;

  return (
    <div className="animate-message-in flex flex-col gap-3">
      <div
        className={cn(
          "flex items-start gap-3",
          isUser && "flex-row-reverse",
        )}
      >
        {/* Avatar */}
        <span
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
            /**
             * Zemin YALNIZCA fotoğraf YOKKEN.
             *
             * Asistan tarafında logo şeffaf zeminli ve kendi renklerini
             * taşıyor; arkasına renk koymak markayı ikinci bir renkle
             * çerçevelemek olurdu. Kullanıcı tarafında ise fotoğraf varsa
             * zemin görünmüyor bile — ama `overflow-hidden` ile birlikte
             * kalması, yüklenmemiş bir görselin arkasında boş bir delik
             * bırakmıyor.
             */
            isUser && !avatarUrl && "bg-surface-muted text-muted",
          )}
          aria-hidden
        >
          {isUser ? (
            avatarUrl ? (
              /*
                `next/image` DEĞİL düz `<img>` — SidebarAccount'taki aynı
                gerekçe: Google'ın avatar host'unu izinli listeye eklemek
                gerekirdi ve sağlayıcı adresini değiştirdiğinde avatar sessizce
                kırılırdı. 32 piksellik tek görsel için bu takas ters.

                `referrerPolicy="no-referrer"`: Google bazı hesaplarda
                referrer gönderen isteklere 403 dönüyor ve avatar boş kalıyor.
              */
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt=""
                width={32}
                height={32}
                className="size-8 rounded-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : user ? (
              /*
                Giriş yapılmış ama fotoğraf yok — jenerik ikon yerine baş harf.
                Kenar çubuğundaki hesap satırı da aynı şeyi yapıyor; iki yerde
                aynı kullanıcı için iki farklı yedek göstermek tutarsız olurdu.
              */
              <span className="text-xs font-semibold text-brand">
                {user.name.trim().charAt(0).toLocaleUpperCase("tr-TR")}
              </span>
            ) : (
              // Misafir: gösterilecek bir kimlik yok.
              <UserIcon className="size-4" />
            )
          ) : (
            /**
             * Sohbetteki her asistan mesajının başında marka işareti duruyor;
             * jenerik bir "yıldız" ikonu yerine logo, konuşanın kim olduğunu
             * söyleyen tek görsel.
             */
            <Logo size={32} className="rounded-full" />
          )}
        </span>

        {/* Balon */}
        <div
          className={cn(
            "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[75%]",
            isUser
              ? "rounded-tr-sm bg-brand text-brand-foreground"
              : "rounded-tl-sm border border-border bg-surface text-foreground",
          )}
        >
          {/* Sunucudan gelen metin düz metindir; satır sonlarını korumak için
              `whitespace-pre-wrap` kullanılır. HTML olarak yorumlanmaz. */}
          <p className="whitespace-pre-wrap">{message.content}</p>

          {message.createdAt ? (
            <time
              dateTime={message.createdAt}
              className={cn(
                "mt-1 block text-[10px] tabular-nums",
                isUser ? "text-brand-foreground/60" : "text-muted",
              )}
            >
              {formatTime(message.createdAt)}
            </time>
          ) : null}
        </div>
      </div>

      {/* Ürün tavsiyeleri — balonun altında, tam genişlikte */}
      {recommendations.length > 0 ? (
        <RecommendationView products={recommendations} />
      ) : null}
    </div>
  );
}
