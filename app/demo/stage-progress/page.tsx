import type { Metadata } from "next";

import { StageProgress } from "@/components/chat/StageProgress";
import type { ConversationStage } from "@/types/chat";

/**
 * /demo/stage-progress — aşama göstergesinin tüm durumları.
 *
 * Canlı sohbette aynı anda tek bir aşama görülebiliyor ve sonrakilere geçmek
 * gerçek istek gerektiriyor. Burada beşi birden yan yana.
 *
 * SİLİNEBİLİR: ürün için gerekli değil.
 */

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const STAGES: ConversationStage[] = [
  "GREETING",
  "PRODUCT_TYPE",
  "PRIORITIES",
  "RECOMMENDATION",
  "COMPLETED",
];

export default function StageProgressDemoPage() {
  return (
    <main className="min-h-dvh bg-background px-6 py-16">
      <div className="mx-auto flex max-w-2xl flex-col gap-10">
        <h1 className="text-xl font-semibold">Aşama göstergesi</h1>

        <div className="flex flex-col gap-6">
          {STAGES.map((stage) => (
            <div key={stage} className="flex flex-col gap-2">
              <code className="text-[11px] text-muted">{stage}</code>
              <StageProgress current={stage} />
            </div>
          ))}
        </div>

        {/* Başlıktaki gerçek bağlamı taklit eder: 56 piksellik şerit. */}
        <div className="flex flex-col gap-2">
          <code className="text-[11px] text-muted">
            h-14 başlık içinde (gerçek bağlam)
          </code>
          <header className="flex h-14 items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4">
            <StageProgress current="PRIORITIES" />
            <span className="text-xs text-muted">…diğer düğmeler</span>
          </header>
        </div>
      </div>
    </main>
  );
}
