import { MessagesSquare, ScanSearch, Sparkles } from "lucide-react";

/**
 * Ana sayfa — Server Component.
 *
 * Bu sayfa şu an sadece iskelet/karşılama ekranıdır. Adım 3'te sohbet
 * arayüzü (`<ChatContainer />`) buraya, tek bir Client Component adası
 * olarak yerleştirilecektir; sayfanın geri kalanı Server Component kalır.
 */

/** Karşılama ekranında gösterilen özellik kartları. */
const FEATURES = [
  {
    icon: MessagesSquare,
    title: "Sohbetle anla",
    description:
      "Ne aradığını yazman yeterli. Asistan, oyuncu mu ofis mi kullanacağını, bütçe önceliğini sorarak ihtiyacını netleştirir.",
  },
  {
    icon: ScanSearch,
    title: "Pazaryerlerini tara",
    description:
      "Trendyol, Hepsiburada ve Amazon TR üzerindeki fiyat, puan ve yorum verileri tek bir havuzda toplanır.",
  },
  {
    icon: Sparkles,
    title: "F/P ile sırala",
    description:
      "Fiyat, yorum puanı ve yorum sayısı matematiksel bir formülle harmanlanır; sana sadece en iyi 3 ürün gelir.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-12 px-4 py-16 sm:px-6 lg:px-8">
      <section className="flex flex-col items-center gap-5 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
          <span className="size-1.5 rounded-full bg-accent" />
          Adım 1 — proje iskeleti kuruldu
        </span>

        <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
          Ne alacağını bilmiyorsan,{" "}
          <span className="text-brand">konuşarak bul.</span>
        </h1>

        <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted sm:text-lg">
          BioMatch, klasik fiyat karşılaştırma sitelerinin aksine seninle sohbet eder.
          İhtiyacını anlar, doğru soruları sorar ve fiyat/performans oranı en yüksek
          ürünleri doğrudan satın alma linkleriyle önüne getirir.
        </p>
      </section>

      <section className="grid w-full gap-4 sm:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, description }) => (
          <article
            key={title}
            className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 shadow-sm"
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-surface-muted text-brand">
              <Icon className="size-5" aria-hidden />
            </span>
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="text-sm leading-relaxed text-muted">{description}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
