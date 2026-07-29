import { Fragment } from "react";

import { cn } from "@/lib/utils";
import type { ConversationStage } from "@/types/chat";

interface StageProgressProps {
  current: ConversationStage;
  className?: string;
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

/** Durum makinesinin aşamasını 0..4 arası bir ilerleme indeksine çevirir. */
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
 * ---------------------------------------------------------------------------
 * Aşama göstergesi — noktalı ray
 * ---------------------------------------------------------------------------
 * Saf sunum bileşenidir; durum makinesi sunucuda yaşar, burası yalnızca gelen
 * `stage` değerini görselleştirir.
 *
 * İKİ SATIR: üstte ray (noktalar + aralarındaki bağlantılar), altta etiketler.
 * Etiketleri noktaların yanına değil ALTINA almak, üç etiketi yan yana
 * dizmekten doğan genişlik sorununu bitiriyor — eski hâlde "Öncelikler" gibi
 * uzun bir kelime çubuğu şişiriyor ve dar başlıkta taşırıyordu. Şimdi genişlik
 * sabit, metin uzunluğundan bağımsız.
 *
 * ERİŞİLEBİLİRLİK: ray tamamen `aria-hidden` — noktalar ve çizgiler görsel bir
 * tekrar. Anlamı taşıyan liste alttaki etiketler; adım sayısı, sırası ve hangi
 * adımda olunduğu oradan okunuyor.
 * ---------------------------------------------------------------------------
 */
export function StageProgress({ current, className }: StageProgressProps) {
  const activeIndex = toStepIndex(current);

  /** Kaçıncı adımdayız — `COMPLETED` taşmasın diye üst sınıra kırpılıyor. */
  const shownStep = Math.min(activeIndex, STEPS.length);

  return (
    <div className={cn("flex w-56 flex-col gap-1", className)}>
      {/*
        --- Ray ---
        `h-6` ve içerideki `size-5` hale: hale rayın içine 2'şer piksel payla
        sığıyor. Hale daha büyük olsaydı kapsayıcıyı taşırır ve `h-14`
        başlıkta üstteki/alttaki kenarlığa değerdi.
      */}
      <div
        aria-hidden
        className="flex h-6 items-center rounded-full border border-border bg-surface-muted px-2"
      >
        {STEPS.map((step, index) => {
          const stepNumber = index + 1;
          const isDone = activeIndex > stepNumber;
          const isActive = activeIndex === stepNumber;

          /**
           * Bu noktadan ÖNCEKİ bağlantı dolu mu?
           *
           * Bir önceki adım tamamlandıysa dolu. `index` zaten önceki adımın
           * numarasına eşit (0 tabanlı indeks, 1 tabanlı numara), o yüzden
           * karşılaştırma doğrudan onunla yapılıyor.
           */
          const isLinkFilled = activeIndex > index;

          return (
            <Fragment key={step.stage}>
              {index > 0 ? (
                <span
                  className={cn(
                    "h-0.5 flex-1 rounded-full transition-colors duration-300",
                    isLinkFilled ? "bg-brand" : "bg-border",
                  )}
                />
              ) : null}

              <span className="relative flex shrink-0 items-center justify-center">
                {/*
                  Aktif adımın nokta nokta halesi. `border-dotted` referanstaki
                  ayrı ayrı noktacıkları tek bir kenarlıkla veriyor; her
                  noktayı ayrı eleman olarak çizmek on iki fazladan düğüm
                  demekti.
                */}
                {isActive ? (
                  <span className="absolute size-5 rounded-full border-2 border-dotted border-brand/70" />
                ) : null}

                <span
                  className={cn(
                    "rounded-full transition-colors duration-300",
                    isActive ? "size-2.5 bg-brand" : "size-2",
                    isDone && "bg-brand",
                    !isDone && !isActive && "bg-border",
                  )}
                />
              </span>
            </Fragment>
          );
        })}
      </div>

      {/* --- Etiketler --- */}
      <ol
        className="flex text-[10px] font-medium leading-none"
        aria-label={`Sohbet ilerlemesi: ${STEPS.length} adımdan ${shownStep}. adım`}
      >
        {STEPS.map((step, index) => {
          const stepNumber = index + 1;
          const isDone = activeIndex > stepNumber;
          const isActive = activeIndex === stepNumber;

          return (
            <li
              key={step.stage}
              aria-current={isActive ? "step" : undefined}
              className={cn(
                /**
                 * Üç eşit sütun: ortadaki etiket %50'ye, yani ortadaki
                 * noktanın altına denk geliyor. Kenardakiler kendi uçlarına
                 * yaslanıyor — noktalar da rayın uçlarında olduğu için hizalar
                 * örtüşüyor.
                 */
                "flex-1 truncate transition-colors duration-300",
                index === 0 && "text-left",
                index === STEPS.length - 1 && "text-right",
                index !== 0 && index !== STEPS.length - 1 && "text-center",
                isActive && "text-brand",
                isDone && "text-brand/70",
                !isDone && !isActive && "text-muted",
              )}
            >
              {step.label}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
