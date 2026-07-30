"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Logo } from "@/components/brand/Logo";

/**
 * ---------------------------------------------------------------------------
 * Hata sınırı — çizim sırasında patlayan her şey
 * ---------------------------------------------------------------------------
 * Bu dosya olmadan, bir sayfanın çiziminde çıkan hata kullanıcıya Next.js'in
 * varsayılan ekranını gösteriyordu: üretimde bomboş bir "Application error"
 * satırı, İngilizce ve temasız. Kullanıcının elinde ne olduğuna dair bir bilgi
 * ne de yapabileceği bir şey kalıyordu.
 *
 * `"use client"` ŞART: hata sınırları React'ın istemci tarafı mekanizması.
 * Sunucu bileşeni olarak yazılamaz.
 *
 * ---------------------------------------------------------------------------
 * NE GÖSTERİLİYOR, NE GÖSTERİLMİYOR
 * ---------------------------------------------------------------------------
 * `error.message` kullanıcıya YAZILMIYOR. Üretim derlemesinde Next zaten mesajı
 * siliyor ama geliştirmede silmiyor; ekrana basmak, ekran görüntüsüyle
 * paylaşılabilen bir yığın izi demek olurdu. Gösterilen tek teknik değer
 * `digest` — sunucu logundaki kaydı bulmaya yarayan, kendi başına hiçbir şey
 * anlatmayan kısa bir imza.
 *
 * `reset()` sayfayı yeniden çizmeyi dener. Geçici bir arızada (kopan bir ağ
 * isteği) gerçekten işe yarıyor; kalıcı bir hatada aynı ekrana dönüyor, o yüzden
 * yanında bir çıkış yolu da var.
 * ---------------------------------------------------------------------------
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  /**
   * Tarayıcı konsoluna bir kez yazılır. Sunucu tarafındaki hata zaten sunucu
   * logunda; buradaki kayıt, istemcide oluşan hataların tek izi.
   */
  useEffect(() => {
    console.error("[error] Sayfa çizilemedi.", error);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      <Link href="/" className="flex items-center gap-2">
        <Logo className="size-8" aria-hidden />
        <span className="text-sm font-semibold">BioMatch</span>
      </Link>

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Bir şeyler ters gitti</h1>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          Bu sayfa yüklenirken beklenmeyen bir hata oluştu. Sohbet geçmişin
          etkilenmedi — tekrar denemek çoğu zaman yetiyor.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover"
        >
          Tekrar dene
        </button>

        <Link
          href="/"
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-surface-muted"
        >
          Sohbete dön
        </Link>
      </div>

      {error.digest ? (
        <p className="text-xs text-muted">
          Hata kodu: <code className="font-mono">{error.digest}</code>
        </p>
      ) : null}
    </main>
  );
}
