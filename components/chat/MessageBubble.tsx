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
 * Ürün ızgarasında tek bir kartın yerleşimi — yalnızca `lg` ve üstü.
 *
 * NEDEN 6 SÜTUN: sabit `lg:grid-cols-3` ızgarada 4 ürün 3+1'e bölünüyordu ve
 * tek başına kalan dördüncü kart, sol kenara yaslı boşlukla birlikte kırık
 * görünüyordu. 6 sütun hem 3'e hem 2'ye tam bölündüğü için her adet kendi
 * düzenini kurabiliyor — 12 sütun da işe yarardı ama gereksiz.
 *
 * Adede göre:
 *   1  -> ortada tek kart
 *   2  -> ortada iki kart (3'lünün kart genişliğiyle aynı; yarım genişlik
 *         yapsaydık aynı sohbette kartlar birbirinden farklı boyutta olurdu)
 *   3  -> yan yana üç
 *   4  -> 2 + 2
 *   5  -> 3 + 2, alttakiler ÜSTTEKİLERİN KESİŞİMİNE oturur: alt kart 2.–3.
 *         sütunu kaplar, yani üstteki 1. (1–2) ve 2. (3–4) kartın tam arasına
 *   6+ -> satır başına üç
 *
 * `col-start` verilen kartlar bir sonraki satıra kendiliğinden düşer: ızgara
 * yerleştirme algoritması, istenen sütunun boş olduğu ilk satırı arıyor.
 */
function gridItemClass(count: number, index: number): string {
  if (count === 1) return "lg:col-span-2 lg:col-start-3";

  if (count === 2) {
    return index === 0
      ? "lg:col-span-2 lg:col-start-2"
      : "lg:col-span-2 lg:col-start-4";
  }

  if (count === 4) return "lg:col-span-3";

  if (count === 5) {
    if (index === 3) return "lg:col-span-2 lg:col-start-2";
    if (index === 4) return "lg:col-span-2 lg:col-start-4";
    return "lg:col-span-2";
  }

  // 3, 6 ve üstü: satır başına üç, artan kart normal akışta devam eder.
  return "lg:col-span-2";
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
          className="grid gap-3 pl-11 sm:grid-cols-2 lg:grid-cols-6"
          aria-label="Önerilen ürünler"
        >
          {recommendations.map((product, index) => (
            <li
              key={product.id}
              className={cn(
                "flex",
                gridItemClass(recommendations.length, index),
              )}
            >
              <ProductCard product={product} className="w-full" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
