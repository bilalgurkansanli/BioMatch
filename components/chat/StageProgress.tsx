import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ConversationStage } from "@/types/chat";

interface StageProgressProps {
  current: ConversationStage;
}

/**
 * Kullanıcıya gösterilen aşamalar. `GREETING` bilerek listede yok: henüz
 * hiçbir şey söylenmemişken ilerleme göstermek yanıltıcı olurdu.
 * `COMPLETED` ise son adımın tamamlanmış hâli olarak temsil edilir.
 */
const STEPS = [
  { stage: "PRODUCT_TYPE", label: "Ürün" },
  { stage: "PRIORITIES", label: "Öncelikler" },
  { stage: "RECOMMENDATION", label: "Tavsiye" },
] as const satisfies ReadonlyArray<{ stage: ConversationStage; label: string }>;

/** Durum makinesinin aşamasını 0..3 arası bir ilerleme indeksine çevirir. */
function toStepIndex(stage: ConversationStage): number {
  switch (stage) {
    case "GREETING":
      return 0;
    case "PRODUCT_TYPE":
      return 1;
    case "PRIORITIES":
      return 2;
    case "RECOMMENDATION":
      return 3;
    case "COMPLETED":
      return STEPS.length + 1;
  }
}

/**
 * Sohbetin hangi aşamada olduğunu gösteren yatay ilerleme çubuğu.
 *
 * Saf sunum bileşenidir — durum makinesinin kendisi sunucuda yaşar, burası
 * yalnızca gelen `stage` değerini görselleştirir.
 */
export function StageProgress({ current }: StageProgressProps) {
  const activeIndex = toStepIndex(current);

  return (
    <ol
      className="flex items-center gap-1.5 text-[11px]"
      aria-label={`Sohbet ilerlemesi: ${STEPS.length} adımdan ${Math.min(activeIndex, STEPS.length)}. adım`}
    >
      {STEPS.map((step, index) => {
        const stepNumber = index + 1;
        const isDone = activeIndex > stepNumber;
        const isActive = activeIndex === stepNumber;

        return (
          <li key={step.stage} className="flex items-center gap-1.5">
            <span
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors",
                isDone && "bg-accent/10 text-accent",
                isActive && "bg-brand/10 text-brand",
                !isDone && !isActive && "text-muted",
              )}
              aria-current={isActive ? "step" : undefined}
            >
              {isDone ? <Check className="size-3" aria-hidden /> : null}
              {step.label}
            </span>

            {/* Adımlar arası bağlantı çizgisi (sonuncudan sonra yok) */}
            {index < STEPS.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  "h-px w-3 transition-colors sm:w-5",
                  isDone ? "bg-accent/40" : "bg-border",
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
