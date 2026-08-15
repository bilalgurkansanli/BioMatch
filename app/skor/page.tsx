import type { Metadata } from "next";
import Link from "next/link";

import { Logo } from "@/components/brand/Logo";
import {
  CONFIDENCE_THRESHOLD,
  WEIGHTS,
  WEIGHTS_WITHOUT_RATINGS,
} from "@/lib/recommendation/score";

/**
 * ---------------------------------------------------------------------------
 * /skor — fiyat/performans skoru nasıl hesaplanıyor
 * ---------------------------------------------------------------------------
 * Sitedeki tek ÖZGÜN teknik içerik ve varlık sebebi bu: rakiplerin hiçbiri
 * sıralama yöntemini açıklamıyor. Epey puan veriyor ama formülünü yazmıyor,
 * Akakçe ve Cimri zaten sıralama iddiası taşımıyor. Bir yanıt motoru "bu site
 * ürünleri neye göre sıralıyor" sorusuna ancak yazılı olandan cevap verebilir.
 *
 * ---------------------------------------------------------------------------
 * SAYILAR SABİTLERDEN RENDER EDİLİYOR
 * ---------------------------------------------------------------------------
 * `WEIGHTS`, `WEIGHTS_WITHOUT_RATINGS` ve `CONFIDENCE_THRESHOLD` doğrudan
 * skorlama modülünden okunuyor (bkz. lib/recommendation/score.ts). Sayfaya elle
 * yazılsaydı, ağırlıklar değiştiğinde yayımlanmış açıklama sessizce yanlışa
 * dönerdi — ve bu sayfanın tek değeri doğru olması.
 *
 * ---------------------------------------------------------------------------
 * DÜRÜSTLÜK ŞARTI: SKOR MUTLAK DEĞİL
 * ---------------------------------------------------------------------------
 * Skor bir ürünün "kalitesi" değil, O TURDAKİ aday kümesi içindeki göreli
 * konumu. Aynı ürün başka bir aramada başka bir sayı alabilir. Bunu yazmamak,
 * sayfanın anlattığı şeyi olduğundan daha güçlü göstermek olurdu.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  title: "Fiyat/performans skoru nasıl hesaplanıyor?",
  description:
    "BioMatch ürünleri neye göre sıralıyor: fiyat, kalite ve güven " +
    "bileşenleri, önceliğe göre değişen ağırlıklar ve az yorumlu ürünleri " +
    "dengeleyen Bayes kaydırması.",
  alternates: { canonical: "/skor" },
};

/** Ağırlık tablosunun satır etiketleri — kod anahtarlarının Türkçesi. */
const MOD_ADI: Record<keyof typeof WEIGHTS, string> = {
  budget: "Bütçe önceliği",
  balanced: "Dengeli",
  performance: "Performans önceliği",
};

function yuzde(oran: number): string {
  return `%${Math.round(oran * 100)}`;
}

export default function SkorPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-10 px-5 py-12 sm:px-6">
      <header className="flex flex-col gap-5 border-b border-border pb-7">
        <Link href="/" className="flex w-fit items-center gap-2.5">
          <Logo size={28} />
          <span className="text-sm font-semibold">BioMatch</span>
        </Link>

        <h1 className="text-3xl font-semibold leading-snug sm:text-4xl">
          Fiyat/performans skoru nasıl hesaplanıyor?
        </h1>

        <p className="text-base leading-relaxed text-muted sm:text-lg">
          BioMatch ürünleri en ucuzdan pahalıya değil, ödediğin paranın
          karşılığına göre sıralar. Bu sayfa o hesabın adımlarını anlatıyor.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Üç bileşen</h2>

        <p className="text-base leading-relaxed text-muted">
          Her ürün için üç ayrı puan hesaplanır ve bunlar tek bir skorda
          birleştirilir.
        </p>

        <dl className="flex flex-col gap-4">
          <div className="rounded-2xl border border-border bg-surface p-5">
            <dt className="text-base font-semibold">Fiyat</dt>
            <dd className="mt-1.5 text-base leading-relaxed text-muted">
              Ürünün, o turda bulunan diğer adaylara göre ne kadar uygun
              olduğu. Bütçe belirttiysen hedef bandına yakınlık da hesaba girer.
            </dd>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <dt className="text-base font-semibold">Kalite</dt>
            <dd className="mt-1.5 text-base leading-relaxed text-muted">
              Ürünün puanı ve yorum sayısı. Kaynak puan yayımlamıyorsa bu
              bileşen devre dışı kalır — aşağıdaki tabloda ikinci satır bu
              durumu gösteriyor.
            </dd>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <dt className="text-base font-semibold">Güven</dt>
            <dd className="mt-1.5 text-base leading-relaxed text-muted">
              Ürünü kaç mağazanın sattığı. Doksan mağazanın stokladığı bir model
              ile tek mağazada duran bir model aynı piyasa onayını görmemiştir.
            </dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">
          Ağırlıklar önceliğine göre değişir
        </h2>

        <p className="text-base leading-relaxed text-muted">
          Sohbette &quot;bütçe önemli&quot; ya da &quot;performans
          önemli&quot; dediğinde bileşenlerin ağırlığı değişir. Aşağıdaki
          sayılar koddaki değerlerin aynısıdır.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              Önceliğe göre fiyat, kalite ve güven ağırlıkları
            </caption>
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="py-2.5 pr-4 font-semibold">
                  Öncelik
                </th>
                <th scope="col" className="py-2.5 pr-4 font-semibold">
                  Fiyat
                </th>
                <th scope="col" className="py-2.5 pr-4 font-semibold">
                  Kalite
                </th>
                <th scope="col" className="py-2.5 font-semibold">
                  Güven
                </th>
              </tr>
            </thead>
            <tbody className="text-muted">
              {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((mod) => (
                <tr key={mod} className="border-b border-border">
                  <th scope="row" className="py-2.5 pr-4 font-medium">
                    {MOD_ADI[mod]}
                  </th>
                  <td className="py-2.5 pr-4 tabular-nums">
                    {yuzde(WEIGHTS[mod].price)}
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">
                    {yuzde(WEIGHTS[mod].quality)}
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {yuzde(WEIGHTS[mod].confidence)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="mt-2 text-base font-semibold">
          Hiçbir üründe puan yoksa
        </h3>

        <p className="text-base leading-relaxed text-muted">
          Birincil fiyat kaynağı puan ve yorum yayımlamıyor. O durumda kalite
          bileşeni bütün adaylara aynı değeri verirdi ve sıralamada hiçbir ayrım
          yaratmadan harcanırdı. Bu yüzden kalitenin payı fiyat ile güvene
          dağıtılır:
        </p>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              Puan bulunmayan aday kümesinde kullanılan ağırlıklar
            </caption>
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="py-2.5 pr-4 font-semibold">
                  Öncelik
                </th>
                <th scope="col" className="py-2.5 pr-4 font-semibold">
                  Fiyat
                </th>
                <th scope="col" className="py-2.5 font-semibold">
                  Güven
                </th>
              </tr>
            </thead>
            <tbody className="text-muted">
              {(
                Object.keys(
                  WEIGHTS_WITHOUT_RATINGS,
                ) as (keyof typeof WEIGHTS_WITHOUT_RATINGS)[]
              ).map((mod) => (
                <tr key={mod} className="border-b border-border">
                  <th scope="row" className="py-2.5 pr-4 font-medium">
                    {MOD_ADI[mod]}
                  </th>
                  <td className="py-2.5 pr-4 tabular-nums">
                    {yuzde(WEIGHTS_WITHOUT_RATINGS[mod].price)}
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {yuzde(WEIGHTS_WITHOUT_RATINGS[mod].confidence)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">
          Az yorumlu ürünler nasıl dengeleniyor?
        </h2>

        <p className="text-base leading-relaxed text-muted">
          Tek bir beş yıldızlı yorumu olan ürün, dört buçuk puanlı ve iki bin
          yorumlu üründen daha iyi görünmemeli. BioMatch bunun için Bayes
          kaydırması kullanır: bir ürünün puanı, yorum sayısı arttıkça kendi
          puanına, azaldıkça küme ortalamasına yaklaşır.
        </p>

        <p className="text-base leading-relaxed text-muted">
          Eşik {CONFIDENCE_THRESHOLD} yorumdur. Bu sayının altındaki ürünler
          ortalamaya doğru çekilir; üstündekiler kendi puanlarıyla değerlendirilir.
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Skorun anlamadığı şeyler</h2>

        <ul className="flex list-disc flex-col gap-2.5 pl-5 text-base leading-relaxed text-muted">
          <li>
            <strong className="font-medium text-foreground">
              Skor mutlak değil, göreli.
            </strong>{" "}
            Bir ürünün skoru o turdaki aday kümesine göre hesaplanır. Aynı ürün
            başka bir aramada başka bir sayı alabilir.
          </li>
          <li>
            <strong className="font-medium text-foreground">
              Sponsorlu yerleşim yoktur.
            </strong>{" "}
            Sıralama yalnızca yukarıdaki bileşenlerden çıkar; ödemeye bağlı bir
            öne çıkarma mekanizması bulunmaz.
          </li>
          <li>
            <strong className="font-medium text-foreground">
              Ürünü kullanmadık.
            </strong>{" "}
            Skor, kaynaklardan okunan verilerin hesabıdır; bir test ya da
            inceleme sonucu değildir.
          </li>
          <li>
            <strong className="font-medium text-foreground">
              Öneriler hata yapabilir.
            </strong>{" "}
            Sıralama ve gerekçeler otomatik üretilir. Önemli bir alım öncesinde
            ürünün kendi sayfasındaki bilgileri kontrol etmeni öneririz.
          </li>
        </ul>
      </section>

      <footer className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-6 text-sm">
        <Link href="/" className="text-brand hover:underline">
          BioMatch&apos;e dön
        </Link>
        <Link href="/gizlilik" className="text-muted hover:text-foreground">
          Gizlilik Politikası
        </Link>
        <Link href="/kosullar" className="text-muted hover:text-foreground">
          Kullanım Şartları
        </Link>
      </footer>
    </main>
  );
}
