"use client";

import { useState } from "react";

import { Cookie } from "lucide-react";

import { IS_ANALYTICS_CONFIGURED } from "@/lib/analytics/consent";

import { useConsent } from "./useConsent";

/**
 * ---------------------------------------------------------------------------
 * Çerez bandı
 * ---------------------------------------------------------------------------
 * Analitik yapılandırılmamışsa HİÇ gösterilmez: sorulacak bir şey yok. Onay
 * istemenin tek meşru sebebi, onay verilmezse yapılmayacak bir şeyin olması.
 *
 * "Reddet" ile "Kabul et" aynı görsel ağırlıkta. Reddi soluk bir bağlantıya
 * çevirmek yaygın ama karanlık bir kalıp; verilmiş sayılan bir onay, onay
 * değildir.
 *
 * Band sohbetin ÜSTÜNE değil ALTINA yerleşir ve sayfayı kilitlemez: analitik
 * reddedilse de site tamamen çalıştığı için kullanıcıyı karar vermeye zorlamak
 * gereksiz. Karar verilene kadar Clarity zaten yüklenmiyor.
 * ---------------------------------------------------------------------------
 */

export function CookieBanner() {
  const { consent, decide } = useConsent();
  const [showDetails, setShowDetails] = useState(false);

  if (!IS_ANALYTICS_CONFIGURED) return null;
  if (consent !== null) return null;

  return (
    <div
      role="region"
      aria-label="Çerez tercihleri"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur-sm sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Cookie className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />

          <div className="text-[13px] leading-relaxed">
            <p>
              Siteyi nasıl kullandığını anlamak için isteğe bağlı analitik
              çerezleri kullanmak istiyoruz.{" "}
              <button
                type="button"
                onClick={() => setShowDetails((open) => !open)}
                className="underline underline-offset-2 hover:text-brand"
                aria-expanded={showDetails}
              >
                {showDetails ? "Gizle" : "Ayrıntılar"}
              </button>
            </p>

            {showDetails ? (
              <div className="mt-2 flex flex-col gap-1.5 text-[12px] text-muted">
                <p>
                  <strong className="font-medium text-foreground">
                    Zorunlu (reddedilemez):
                  </strong>{" "}
                  oturum açma ve kullanım hakkının takibi. Bunlar olmadan giriş
                  yapılamaz.
                </p>
                <p>
                  <strong className="font-medium text-foreground">
                    Analitik (isteğe bağlı):
                  </strong>{" "}
                  Microsoft Clarity — hangi düğmelere tıklandığı, sayfanın ne
                  kadar kaydırıldığı ve fare hareketleri. Yazdığın sohbet
                  metinleri maskelenir, kayda girmez. Reddedersen betik sayfaya
                  hiç yüklenmez.
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decide("rejected")}
            /**
             * `min-h-10` mobilde: onay bandı ekranın en altında duruyor, yani
             * başparmağın en zor isabet ettirdiği yerde. 34 piksellik bir
             * düğmede yanlışlıkla "Kabul et"e basmak, kullanıcının vermediği
             * bir onayı vermiş saymak olurdu — iki düğme de büyütüldü.
             */
            className="min-h-10 flex-1 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-background sm:min-h-0 sm:flex-none"
          >
            Reddet
          </button>

          <button
            type="button"
            onClick={() => decide("accepted")}
            className="min-h-10 flex-1 rounded-lg bg-brand px-3 py-2 text-xs font-medium text-brand-foreground transition-colors hover:bg-brand-hover sm:min-h-0 sm:flex-none"
          >
            Kabul et
          </button>
        </div>
      </div>
    </div>
  );
}
