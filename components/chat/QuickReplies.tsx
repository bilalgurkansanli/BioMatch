import { cn } from "@/lib/utils";

interface QuickRepliesProps {
  /** Asistanın önerdiği hazır cevaplar (örn. "Oyun için", "Ofis için"). */
  options: string[];
  disabled?: boolean;
  onSelect: (option: string) => void;
}

/**
 * Son asistan mesajının altında beliren tek tıklık cevap seçenekleri.
 *
 * Durum makinesinin filtreleme aşamasında (PRIORITIES) kullanıcının yazmak
 * zorunda kalmadan ilerlemesini sağlar. Seçenek tıklanınca normal bir mesaj
 * olarak gönderilir; yani klavyeyle yazmakla arasında akış farkı yoktur.
 */
export function QuickReplies({
  options,
  disabled = false,
  onSelect,
}: QuickRepliesProps) {
  if (options.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2 pl-11" role="group" aria-label="Hızlı yanıtlar">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(option)}
          className={cn(
            /**
             * Dokunma hedefi mobilde 40 piksel. Bunlar sohbetin en çok
             * dokunulan öğeleri — kullanıcı yazmak yerine bunlara basarak
             * ilerliyor — ve 30 pikselde parmakla ıskalanıyorlardı. Masaüstünde
             * eski ölçü korunuyor: imleç hassas ve daha iri düğmeler satır
             * aralığını gereksiz açardı.
             */
            "min-h-10 sm:min-h-0",
            "flex items-center rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium",
            "transition-colors hover:border-brand hover:text-brand",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-foreground",
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
