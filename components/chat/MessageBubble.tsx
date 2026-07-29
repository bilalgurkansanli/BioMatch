import { User as UserIcon } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/types/chat";

import { ProductCard } from "./ProductCard";

interface MessageBubbleProps {
  message: ChatMessage;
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
 *   3. Tavsiye mesajı   — asistan balonunun altında ürün kartları ızgarası
 *
 * `SYSTEM` rolündeki mesajlar bağlamı yeniden kurmak için saklanır ama
 * kullanıcıya gösterilmez.
 */
export function MessageBubble({ message }: MessageBubbleProps) {
  if (message.role === "SYSTEM") {
    return null;
  }

  const isUser = message.role === "USER";
  const recommendations = message.recommendations ?? [];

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
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
            isUser
              ? "bg-surface-muted text-muted"
              : /**
                 * Asistan tarafında zemin YOK.
                 *
                 * Logo şeffaf zeminli ve kendi renklerini taşıyor; arkasına
                 * `bg-brand/10` koymak markanın rengini ikinci bir renkle
                 * çerçevelemek olurdu. Kullanıcı tarafında zemin kalıyor,
                 * çünkü oradaki jenerik ikonun tek ayırt edici işareti o.
                 */
                "",
          )}
          aria-hidden
        >
          {isUser ? (
            <UserIcon className="size-4" />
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

      {/* Ürün tavsiyeleri — balonun altında, tam genişlikte ızgara */}
      {recommendations.length > 0 ? (
        <ul
          className="grid gap-3 pl-11 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="Önerilen ürünler"
        >
          {recommendations.map((product) => (
            <li key={product.id} className="flex">
              <ProductCard product={product} className="w-full" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
