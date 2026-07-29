import Link from "next/link";
import { notFound } from "next/navigation";

import { Logo } from "@/components/brand/Logo";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { getChatStore } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * /s/{token} — paylaşılan sohbetin herkese açık, SALT OKUNUR görünümü
 * ---------------------------------------------------------------------------
 * Buraya gelen kişi giriş yapmış olmak zorunda değil; yetkilendirme adresteki
 * anahtarın kendisi (bkz. lib/chat/session-store.ts, `transcriptByShareToken`).
 *
 * Sayfada sohbete YAZILAMAZ ve oturum kimliği hiç gönderilmez. Kimlik
 * sızsaydı, bağlantıyı alan kişi sohbeti değiştirebilirdi.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

/**
 * ARAMA MOTORLARINA KAPALI.
 *
 * Paylaşım bağlantısı "bu kişiye gönderdim" demek, "internete yayınladım"
 * demek değil. Dizine girseydi, kullanıcının bir arkadaşına attığı sohbet
 * Google sonuçlarında çıkabilirdi — kimsenin beklemediği bir sonuç.
 */
export const metadata = {
  /**
   * `absolute` — kök düzendeki başlık şablonu bu sayfaya UYGULANMASIN.
   * Uygulanınca "Paylaşılan sohbet — BioMatch | BioMatch" çıkıyordu.
   */
  title: { absolute: "Paylaşılan sohbet — BioMatch" },
  robots: { index: false, follow: false },
};

export default async function SharedChatPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const store = await getChatStore();
  const shared = await store.transcriptByShareToken(token);

  /**
   * Anahtar yoksa ya da iptal edilmişse 404. "Bu bağlantı iptal edilmiş" gibi
   * bir ayrım YAPILMIYOR: geçersiz bir anahtarla deneyen birine "böyle bir
   * sohbet vardı ama kapatıldı" demek, olmayan bir bilgiyi doğrulamak olurdu.
   */
  if (!shared) notFound();

  const tarih = new Date(shared.updatedAt).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-3 border-b border-border pb-5">
        <Link href="/" className="flex w-fit items-center gap-2">
          <Logo className="size-7" aria-hidden />
          <span className="text-sm font-semibold">BioMatch</span>
        </Link>

        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold leading-snug">{shared.title}</h1>
          <p className="text-xs text-muted">
            Paylaşılan sohbet · {tarih} · salt okunur
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-5">
        {shared.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
      </div>

      <footer className="mt-auto flex flex-col gap-3 border-t border-border pt-5">
        <p className="text-xs leading-relaxed text-muted">
          Bu sohbet bir BioMatch kullanıcısı tarafından paylaşıldı. Ürün
          önerileri ve açıklamaları yapay zeka tarafından üretilmiştir ve hatalı
          olabilir; fiyatlar paylaşıldığı andan bu yana değişmiş olabilir.
        </p>

        <Link
          href="/"
          className="w-fit rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover"
        >
          Kendi aramanı yap
        </Link>
      </footer>
    </main>
  );
}
