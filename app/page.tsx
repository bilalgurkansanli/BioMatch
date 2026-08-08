import type { Metadata } from "next";
import Link from "next/link";

import {
  ArrowRight,
  BadgeTurkishLira,
  ClipboardList,
  MessageSquare,
  Scale,
  Store,
  TriangleAlert,
} from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { StructuredData } from "@/components/seo/StructuredData";
import { TIER_LIMITS } from "@/lib/chat/tier";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import {
  MAX_RECOMMENDATIONS,
  MIN_RECOMMENDATIONS,
} from "@/lib/recommendation/score";

/**
 * ---------------------------------------------------------------------------
 * / — tanıtım sayfası
 * ---------------------------------------------------------------------------
 * Bu adres eskiden sohbetin kendisiydi ve giriş kapısının arkasındaydı.
 * Taşınmasının sebebi ölçülmüş bir arıza: Google OAuth marka doğrulaması
 * "ana sayfanız uygulamanın amacını açıklamıyor" ve "yapılandırdığınız ad ana
 * sayfadaki adla eşleşmiyor" diyerek reddetti. Sebep, doğrulayıcının gördüğü
 * şeyin 15 baytlık boş bir yönlendirme gövdesi olmasıydı (ölçüldü 2026-08-09).
 * Aynı boşluk arama motorunda da vardı: dizine açık tek sayfa bir giriş
 * duvarıydı ve toplam 761 karakter metin taşıyordu.
 *
 * ---------------------------------------------------------------------------
 * SUNUCU BİLEŞENİ, HİÇ JAVASCRIPT YOK
 * ---------------------------------------------------------------------------
 * Sayfada tek bir etkileşim yok — bağlantılar dışında. Client Component
 * yapmanın karşılığı olmadığı gibi, statik üretilmesi de bu sayede mümkün:
 * doğrulayıcı ve arama motoru dolu HTML görüyor, ziyaretçi de sayfayı
 * beklemeden okuyor.
 *
 * ÇEREZE GÖRE DEĞİŞMİYOR. "Kapıyı geçmiş kullanıcıya farklı içerik göster"
 * denenebilirdi ama sayfayı dinamikleştirir ve arama motoruna gösterilen
 * içerikle ziyaretçinin gördüğü içeriği ayırırdı. Düğme herkese aynı yere
 * çıkıyor; kapının kimi içeri alacağına `middleware.ts` karar veriyor.
 *
 * ---------------------------------------------------------------------------
 * SAYILAR KODDAN GELİYOR
 * ---------------------------------------------------------------------------
 * Kota, saklama süresi ve öneri aralığı elle yazılmadı; `TIER_LIMITS`,
 * `CHAT_RETENTION_DAYS` ve `MIN/MAX_RECOMMENDATIONS` üzerinden okunuyor. Elle
 * yazılsaydı biri kotayı değiştirdiğinde tanıtım sayfası sessizce yalan
 * söylemeye başlardı — ve bir vaadin en kötü hâli, doğru sanılan yanlış hâlidir.
 * Aynı kural politika metinlerinde de uygulanıyor (bkz. lib/legal/policy.ts).
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  /**
   * `absolute` — kök düzendeki `%s | BioMatch` şablonu BURAYA uygulanmasın.
   * Ana sayfanın başlığı markanın kendisi; şablon "BioMatch | BioMatch" gibi
   * bir tekrar üretirdi.
   *
   * Metin, Google'ın marka doğrulamasında aradığı şeyi de karşılıyor: adın
   * kendisi ve ne işe yaradığı, ilk satırda.
   */
  title: {
    absolute: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
  },
  description:
    "Ne aradığını sohbetle anlat; BioMatch doğru soruları sorup " +
    "fiyat/performans oranı en yüksek ürünleri bulsun. Türkiye'deki " +
    "mağazaların fiyatlarını karşılaştırır, ücretsizdir.",
  alternates: { canonical: "/" },
};

const GUEST = TIER_LIMITS.guest;
const MEMBER = TIER_LIMITS.member;

/** Üç adım — kullanıcının gerçekten yaşadığı akış, süslenmemiş hâliyle. */
const ADIMLAR = [
  {
    icon: MessageSquare,
    baslik: "Ne aradığını anlat",
    metin:
      "Teknik terim gerekmiyor. “Oğluma havuzda kullanacağı numaralı deniz " +
      "gözlüğü, bütçem 500 lira” yeter.",
  },
  {
    icon: ClipboardList,
    baslik: "Birkaç soru cevapla",
    metin:
      "Asistan kategoriye özel sorular sorar — kullanım alanı, öncelik, " +
      "bütçe. Zaten söylediklerini tekrar sormaz.",
  },
  {
    icon: BadgeTurkishLira,
    baslik: "Listeni al",
    metin:
      `Elde kaç gerçekten iyi seçenek varsa ${MIN_RECOMMENDATIONS}–${MAX_RECOMMENDATIONS} ` +
      "ürün gelir. Her biri için neden önerildiği yazılıdır.",
  },
];

/** Ürünün gerçekten yaptığı üç şey. Vaat değil, davranış. */
const OZELLIKLER = [
  {
    icon: Scale,
    baslik: "Fiyat/performans skoru",
    metin:
      "Sıralama en ucuza göre değil, ödediğinin karşılığına göre. Ucuz ama " +
      "zayıf ürün de, iyi ama abartı pahalı ürün de üste çıkmaz.",
  },
  {
    icon: Store,
    baslik: "Mağaza karşılaştırması",
    metin:
      "Aynı ürünü kaç mağazanın sattığını ve en uygun fiyatı gösterir. " +
      "Fiyatın ne zaman alındığı her kartın üstünde yazar.",
  },
  {
    icon: ClipboardList,
    baslik: "Yan yana karşılaştırma",
    metin:
      "Önerilen ürünleri tek tabloda karşılaştırabilir, beğenmediklerini " +
      "eleyip yenilerini isteyebilirsin.",
  },
];

export default function AnaSayfa() {
  return (
    <>
      <StructuredData />

      <div className="flex min-h-dvh flex-col">
        {/*
          Başlık ÇUBUĞU sade: marka ve tek bir eylem. Tanıtım sayfasında gezinme
          menüsü kurmanın karşılığı yok — sayfa zaten tek ekran ve okunacak
          sıra yukarıdan aşağı.
        */}
        <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-sm">
          <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-5 sm:px-8">
            <div className="flex items-center gap-2.5">
              <Logo size={28} />
              <span className="text-sm font-semibold">BioMatch</span>
            </div>

            {/* `min-h-10`: parmakla dokunulan hedef 36 pikselde küçük kalıyordu. */}
            <Link
              href="/sohbet"
              className="flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              Sohbete git
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-5 sm:px-8">
          {/* --- Giriş bölümü --- */}
          <section className="flex flex-col items-center gap-6 py-16 text-center sm:py-24">
            <Logo size={72} />

            <div className="flex max-w-2xl flex-col gap-4">
              {/*
                `h1` MARKANIN ADININ KENDİSİ — ve bu bir tasarım tercihi değil,
                doğrulamanın şartı. Google'ın marka incelemesi "onay ekranındaki
                ad ana sayfadaki adla eşleşmiyor" diyerek reddetmişti; ad
                sayfanın en belirgin başlığı olduğunda o eşleşme tartışmaya
                kapanıyor.

                Slogan `h1`in İÇİNE alınmadı: bir başlık iki iş yapmaya
                kalkınca ikisini de zayıf yapıyor. Ad başlıkta, vaat hemen
                altında ve görsel olarak daha büyük durabiliyor.
              */}
              <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
                BioMatch
              </h1>

              <p className="text-xl font-medium leading-snug sm:text-2xl">
                Ne aradığını anlat, en uygun ürünü bulayım.
              </p>

              <p className="text-base leading-relaxed text-muted sm:text-lg">
                BioMatch, yapay zeka destekli bir alışveriş asistanı. Sohbet
                ederek ihtiyacını netleştirir, Türkiye&apos;deki mağazaların
                fiyatlarını karşılaştırır ve fiyat/performans oranı en yüksek
                ürünleri sıralar.
              </p>
            </div>

            <div className="flex flex-col items-center gap-3">
              <Link
                href="/sohbet"
                className="flex min-h-12 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                Ücretsiz dene
                <ArrowRight className="size-4" aria-hidden />
              </Link>

              <p className="text-xs text-muted">
                Kayıt olmadan deneyebilirsin.
              </p>
            </div>
          </section>

          {/* --- Nasıl çalışır --- */}
          <section className="border-t border-border py-14 sm:py-20">
            <h2 className="text-xl font-semibold sm:text-2xl">Nasıl çalışır</h2>

            <ol className="mt-8 grid gap-6 sm:grid-cols-3">
              {ADIMLAR.map((adim, sira) => (
                <li
                  key={adim.baslik}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                      <adim.icon className="size-4" aria-hidden />
                    </span>
                    {/* Sıra numarası GÖRSEL değil anlamsal: liste zaten `ol`. */}
                    <span className="text-xs font-medium text-muted">
                      {sira + 1}. adım
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold">{adim.baslik}</h3>
                  <p className="text-sm leading-relaxed text-muted">
                    {adim.metin}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* --- Ne yapar --- */}
          <section className="border-t border-border py-14 sm:py-20">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Sıradan bir arama kutusundan farkı
            </h2>

            <div className="mt-8 grid gap-6 sm:grid-cols-3">
              {OZELLIKLER.map((ozellik) => (
                <div key={ozellik.baslik} className="flex flex-col gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-foreground">
                    <ozellik.icon className="size-4" aria-hidden />
                  </span>

                  <h3 className="text-sm font-semibold">{ozellik.baslik}</h3>
                  <p className="text-sm leading-relaxed text-muted">
                    {ozellik.metin}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* --- Kullanım hakları --- */}
          <section className="border-t border-border py-14 sm:py-20">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Ücretsiz, sınırları açık
            </h2>

            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              Hizmet ücretsiz. Sınırlar, her aramanın gerçek bir maliyeti olduğu
              için var — gizli bir kısıt değil, baştan yazılı bir sayı.
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold">Kayıtsız</h3>
                <p className="text-sm text-muted">
                  Toplam {GUEST.searches} ürün araması. Sohbet geçmişi tutulmaz.
                </p>
              </div>

              <div className="flex flex-col gap-2 rounded-2xl border border-brand/30 bg-brand/5 p-5">
                <h3 className="text-sm font-semibold">Google ile giriş</h3>
                <p className="text-sm text-muted">
                  Günde {MEMBER.searches} ürün araması. Sohbetlerin kaydedilir ve{" "}
                  {CHAT_RETENTION_DAYS} gün sonra otomatik silinir.
                </p>
              </div>
            </div>
          </section>

          {/*
            --- DÜRÜSTLÜK BÖLÜMÜ ---
            Bir tanıtım sayfasında sınırları yazmak alışılmadık ama burada
            gerekli: öneriler yapay zeka üretimi ve fiyatlar canlı kaynaklardan
            geliyor. Kullanıcı bunu ürünü kullanırken keşfetmemeli. Aynı
            uyarılar kullanım şartlarında da var; burada olmaları o metnin
            okunmadığı gerçeğine karşı bir önlem.
          */}
          <section className="border-t border-border py-14 sm:py-20">
            <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center gap-3">
                <TriangleAlert className="size-4 shrink-0 text-muted" aria-hidden />
                <h2 className="text-sm font-semibold">Bilmen gerekenler</h2>
              </div>

              <ul className="flex flex-col gap-2.5 text-sm leading-relaxed text-muted">
                <li>
                  Öneriler ve gerekçeler otomatik üretilir; hata yapabilir.
                  Kararı sen veriyorsun.
                </li>
                <li>
                  Fiyatlar kaynaklardan belirli aralıklarla toplanır. Bağlayıcı
                  olan, satıcının sayfasında satın alma anında gördüğün fiyattır.
                </li>
                <li>
                  BioMatch ürün satmaz. Seni satıcının sayfasına yönlendirir;
                  ödeme, teslimat ve garanti satıcının sorumluluğundadır.
                </li>
              </ul>
            </div>
          </section>

          {/* --- Kapanış --- */}
          <section className="border-t border-border py-16 text-center sm:py-20">
            <h2 className="text-xl font-semibold sm:text-2xl">
              Bir şey arıyorsan, anlatarak başla.
            </h2>

            <Link
              href="/sohbet"
              className="mx-auto mt-6 flex min-h-12 w-fit items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
            >
              Sohbeti başlat
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </section>
        </main>

        <footer className="border-t border-border">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex items-center gap-2.5">
              <Logo size={20} />
              <span className="text-xs text-muted">
                BioMatch — yapay zeka destekli alışveriş asistanı
              </span>
            </div>

            {/*
              Alt bilgi bağlantıları `-mx-2` ile hizada kalıyor: dokunma hedefi
              için eklenen yatay dolgu, metnin görsel olarak sağa kaymasına yol
              açmasın diye dışarı doğru geri alınıyor.
            */}
            <nav className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <Link
                href="/gizlilik"
                className="flex min-h-10 items-center rounded-lg px-2 text-muted transition-colors hover:text-foreground"
              >
                Gizlilik Politikası
              </Link>
              <Link
                href="/kosullar"
                className="flex min-h-10 items-center rounded-lg px-2 text-muted transition-colors hover:text-foreground"
              >
                Kullanım Şartları
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </>
  );
}
