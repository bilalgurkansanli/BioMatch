import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/brand/Logo";

/**
 * ---------------------------------------------------------------------------
 * 404 — bulunamayan adres
 * ---------------------------------------------------------------------------
 * Next.js'in kendi varsayılan ekranı İNGİLİZCE ve temasız: siyah beyaz bir
 * "This page could not be found". Uygulamanın geri kalanı Türkçe ve kullanıcının
 * seçtiği temada çiziliyor; hata anında bunların ikisini birden kaybetmek,
 * kullanıcıya "yanlış siteye geldin" hissi verir.
 *
 * BU DOSYA ÜÇ AYRI YOLDAN ÇAĞRILIYOR ve üçünde de aynı ekran doğru:
 *   1. Eşleşmeyen adresler (yanlış yazılan URL).
 *   2. `notFound()` çağrıları — örn. iptal edilmiş paylaşım bağlantısı
 *      (bkz. app/s/[token]/page.tsx).
 *   3. Üretimde kapatılan geliştirme adresleri (bkz. middleware.ts).
 *
 * SEBEP AYRIMI YAPILMIYOR ve bu kasıtlı: "bu bağlantı iptal edilmiş" ile "böyle
 * bir sayfa hiç yok" arasındaki fark, olmayan bir bilginin doğrulanması olurdu.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  title: { absolute: "Sayfa bulunamadı — BioMatch" },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      <Link href="/" className="flex items-center gap-2">
        <Logo className="size-8" aria-hidden />
        <span className="text-sm font-semibold">BioMatch</span>
      </Link>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-muted">404</p>
        <h1 className="text-2xl font-semibold">Bu sayfayı bulamadık</h1>
        <p className="max-w-md text-sm leading-relaxed text-muted">
          Adres yanlış yazılmış ya da sayfa artık burada değil. Paylaşılan bir
          sohbete gelmeye çalışıyorsan bağlantı iptal edilmiş olabilir.
        </p>
      </div>

      <Link
        href="/"
        className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover"
      >
        Sohbete dön
      </Link>
    </main>
  );
}
