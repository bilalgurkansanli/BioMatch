import { Sparkles } from "lucide-react";

/**
 * Asistan yanıt üretirken gösterilen "yazıyor" göstergesi.
 *
 * Saf bir sunum bileşenidir; durum tutmaz. Animasyon CSS ile yapılır
 * (bkz. `.animate-typing-dot` — app/globals.css) ve `prefers-reduced-motion`
 * açıksa kendiliğinden devre dışı kalır.
 */
export function TypingIndicator() {
  return (
    <div className="flex items-start gap-3">
      <span
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand"
        aria-hidden
      >
        <Sparkles className="size-4" />
      </span>

      <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-border bg-surface px-4 py-3">
        {/* Ekran okuyucular için metin; noktalar yalnızca görseldir. */}
        <span className="sr-only">Asistan yanıt hazırlıyor</span>

        {[0, 1, 2].map((index) => (
          <span
            key={index}
            aria-hidden
            className="animate-typing-dot size-1.5 rounded-full bg-muted"
            // Noktaların dalga hâlinde hareket etmesi için kademeli gecikme.
            style={{ animationDelay: `${index * 0.16}s` }}
          />
        ))}
      </div>
    </div>
  );
}
