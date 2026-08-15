import Link from "next/link";

import { Logo } from "@/components/brand/Logo";
import {
  POLICY_UPDATED,
  POLICY_VERSION,
  type PolicyDocument,
} from "@/lib/legal/policy";

/**
 * ---------------------------------------------------------------------------
 * Politika metninin HERKESE AÇIK sayfa hâli
 * ---------------------------------------------------------------------------
 * Aynı metin iki yerde görünüyor ve bu bir tekrar DEĞİL, iki farklı ihtiyacın
 * karşılığı:
 *
 *   1. `PolicyDialog` — giriş ekranındaki pencere. Onay orada alınıyor ve
 *      kullanıcının onayladığı metni aynı ekranda okuyabilmesi gerekiyor.
 *      Metni başka bir sekmeye göndermek, onay kutusunu okunmamış bir
 *      bağlantının yanında bırakmak olurdu.
 *
 *   2. BU SAYFA — dışarıya verilebilen bir ADRES. Google OAuth onay ekranı
 *      gizlilik politikası için bir URL istiyor; bir pencerenin adresi yok.
 *      KVKK tarafında da "politika nerede yayınlı" sorusunun cevabı bir
 *      bağlantı olmak zorunda.
 *
 * İKİSİ AYRIŞMAZ: metin `lib/legal/policy.ts` içinde tek kaynakta duruyor ve
 * ikisi de oradan okuyor. Sayfaya elle kopyalansaydı, kota ya da saklama süresi
 * değiştiğinde biri güncellenip diğeri sessizce yanlışa dönerdi — bir
 * politikanın en kötü hâli, doğru sanılan yanlış hâlidir.
 *
 * SUNUCU BİLEŞENİ: metin sabit, hiçbir etkileşim yok. İstemciye JavaScript
 * göndermenin karşılığı olmadığı gibi, arama motorunun ve OAuth denetçisinin
 * gördüğü HTML'in dolu gelmesi de bu sayede garanti.
 * ---------------------------------------------------------------------------
 */

interface PolicyArticleProps {
  document: PolicyDocument;
  /** Alt kısımda gösterilecek diğer belgenin adresi ve adı. */
  other: { href: string; title: string };
}

export function PolicyArticle({ document: policy, other }: PolicyArticleProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-4 border-b border-border pb-6">
        <Link href="/" className="flex w-fit items-center gap-2">
          <Logo className="size-7" aria-hidden />
          <span className="text-sm font-semibold">BioMatch</span>
        </Link>

        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold leading-snug">{policy.title}</h1>

          {/*
            SÜRÜM YAZILI. Onay bu sürümle birlikte saklanıyor
            (bkz. lib/auth/gate.ts); okuyan kişi hangi metni okuduğunu, biz de
            bir uyuşmazlıkta hangi metnin onaylandığını buradan görebiliyoruz.
            Tarih YAZILMIYOR — elle güncellenen bir tarih, ilk unutulduğunda
            yalan söylemeye başlar.
          */}
          {/*
            SÜRÜM VE TARİH BİRLİKTE. Sürüm "hangi metni onayladın" sorusunun,
            tarih "bu metin ne zaman yazıldı" sorusunun cevabı. Tarih git
            geçmişindeki gerçek değerden geliyor (bkz. POLICY_UPDATED); her
            derlemede tazelenen bir tarih, tazelik sinyalini değersizleştirirdi.
          */}
          <p className="text-xs text-muted">
            Sürüm {POLICY_VERSION} · Son güncelleme:{" "}
            <time dateTime={POLICY_UPDATED}>
              {new Date(POLICY_UPDATED).toLocaleDateString("tr-TR", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </time>
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-7">
        {policy.sections.map((section) => (
          <section key={section.title} className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{section.title}</h2>

            {section.body.map((paragraph) => (
              <p
                key={paragraph.slice(0, 40)}
                className="text-sm leading-relaxed text-muted"
              >
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <footer className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-6 text-sm">
        <Link href={other.href} className="text-brand hover:underline">
          {other.title}
        </Link>

        <Link href="/" className="text-muted hover:text-foreground">
          BioMatch&apos;e dön
        </Link>
      </footer>
    </main>
  );
}
