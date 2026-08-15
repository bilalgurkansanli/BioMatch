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
import { PRODUCT_CACHE_TTL_MS } from "@/lib/products/cache";
import { FAQ } from "@/lib/seo/faq";
import { TIER_LIMITS } from "@/lib/chat/tier";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import {
  MAX_RECOMMENDATIONS,
  MIN_RECOMMENDATIONS,
} from "@/lib/recommendation/score";

/** Fiyat tazeliği saat cinsinden — sabitten okunuyor, elle yazılmıyor. */
const ONBELLEK_SAATI = PRODUCT_CACHE_TTL_MS / (60 * 60 * 1000);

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
        <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-sm">
          <div className="mx-auto flex h-[4.5rem] w-full max-w-6xl items-center justify-between px-5 sm:px-8">
            <div className="flex items-center gap-3">
              <Logo size={32} />
              <span className="text-base font-semibold">BioMatch</span>
            </div>

            {/*
              TEK DÜĞME, İKİ İŞ: "Giriş Yap / Kayıt Ol".
              Ayrı bir "kayıt ol" düğmesi yok çünkü ayrı bir kayıt AKIŞI da yok —
              giriş Google ile yapılıyor ve hesabı olmayan kullanıcı aynı
              düğmeden geçip hesabını orada oluşturuyor. İki düğme göstermek,
              olmayan bir seçim sunmak olurdu.

              Hedef `/login`: kapının kendisi. Kapıyı çoktan geçmiş biri
              tıklarsa `middleware.ts` onu doğrudan `/sohbet`e gönderiyor, yani
              düğme her iki durumda da doğru yere çıkıyor.
            */}
            <Link
              href="/login"
              className="flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
            >
              Giriş Yap / Kayıt Ol
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 sm:px-8">
          {/*
            --- Giriş bölümü ---
            `relative` + `hero-glow`: sohbet ekranının açılışında kullanılan
            aynı ışıma (bkz. app/globals.css). Yeni bir efekt yazmak yerine var
            olanı kullanmak, iki ekranın aynı ürüne ait görünmesini sağlıyor —
            ve tema değiştiğinde ışıma da onunla birlikte değişiyor.
          */}
          <section className="relative flex flex-col items-center gap-7 py-20 text-center sm:py-28">
            <div
              className="hero-glow pointer-events-none absolute inset-x-0 -top-20 -z-10 h-[32rem]"
              aria-hidden
            />

            <Logo size={80} />

            <div className="flex max-w-3xl flex-col gap-5">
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
              <h1 className="text-5xl font-semibold tracking-tight sm:text-6xl">
                BioMatch
              </h1>

              <p className="text-2xl font-medium leading-snug sm:text-3xl">
                Ne aradığını anlat, en uygun ürünü bulayım.
              </p>

              {/*
                TANIM TEK CÜMLEDE VE KAPALI — bilinçli olarak uzun.

                `h1` çıplak "BioMatch" kalmak zorunda: Google OAuth marka
                doğrulaması, ana sayfadaki adın onay ekranındaki adla BİREBİR
                eşleşmesini arıyor (bkz. dosya başındaki not). Ama "BioMatch"
                tek başına biyoteknoloji ya da biyometri çağrıştırıyor; bir dil
                modeli adı duyduğunda onu alışverişe yerleştiremiyor.

                Bu yüzden markanın hemen yanında, adı ve kategoriyi AYNI cümlede
                taşıyan kapalı bir tanım duruyor. Yanıt motorları "X nedir"
                sorusuna cevap verirken bu kalıptaki cümleleri birebir taşıyor;
                iki paragrafa bölünmüş bir tanım o taşımada parçalanıyordu.

                Cümle ürünün gerçeğini söylüyor ve hiçbir vaat eklemiyor:
                ücretsiz olduğu doğru (bkz. TIER_LIMITS — ödeme yok), sohbet
                tabanlı olduğu doğru, sıralamanın fiyat/performans skoruyla
                yapıldığı doğru (bkz. lib/recommendation/score.ts).
              */}
              <p className="text-lg leading-relaxed text-muted sm:text-xl">
                BioMatch, Türkiye&apos;deki mağazaların fiyatlarını karşılaştırıp
                ürünleri fiyat/performans skoruna göre sıralayan, sohbet tabanlı
                ücretsiz bir yapay zeka alışveriş asistanıdır.
              </p>

              <p className="text-base leading-relaxed text-muted sm:text-lg">
                Bir arama kutusu değil: ne aradığını yazarsın, ihtiyacını
                netleştiren sorular sorar, sonra fiyat performans oranı en
                yüksek {MIN_RECOMMENDATIONS}–{MAX_RECOMMENDATIONS} ürünü
                gerekçesiyle birlikte listeler.
              </p>
            </div>

            <div className="flex flex-col items-center gap-3">
              <Link
                href="/sohbet"
                className="group flex min-h-14 items-center gap-2.5 rounded-xl bg-brand px-8 text-base font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
              >
                Ücretsiz dene
                {/*
                  Ok, imleç üzerindeyken bir tık ilerliyor. Süsleme değil bir
                  işaret: düğmenin bir SONRAKİ adıma götürdüğünü, metni
                  okumadan da anlatıyor.
                */}
                <ArrowRight
                  className="size-5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>

              <p className="text-sm text-muted">
                Kayıt olmadan deneyebilirsin.
              </p>
            </div>
          </section>

          {/* --- Nasıl çalışır --- */}
          <section className="border-t border-border py-16 sm:py-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">Nasıl çalışır</h2>

            <ol className="mt-10 grid gap-7 sm:grid-cols-3">
              {ADIMLAR.map((adim, sira) => (
                <li
                  key={adim.baslik}
                  className="flex flex-col gap-3.5 rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-brand/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                      <adim.icon className="size-5" aria-hidden />
                    </span>
                    {/* Sıra numarası GÖRSEL değil anlamsal: liste zaten `ol`. */}
                    <span className="text-sm font-medium text-muted">
                      {sira + 1}. adım
                    </span>
                  </div>

                  <h3 className="text-base font-semibold">{adim.baslik}</h3>
                  <p className="text-base leading-relaxed text-muted">
                    {adim.metin}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* --- Ne yapar --- */}
          <section className="border-t border-border py-16 sm:py-24">
            {/*
              BAŞLIK, SİTENİN EN İYİ AYRIM CÜMLESİ.

              Eskiden başlık "Sıradan bir arama kutusundan farkı" idi ve asıl
              ayırt edici cümle ("Sıralama en ucuza göre değil, ödediğinin
              karşılığına göre") aşağıdaki kartın GÖVDE metninde saklıydı.
              Yanıt motorları başlıkları alıntılıyor, kart metnini değil — en
              iyi cümlenin en görünmez yerde durması ters bir tercihti.
            */}
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Sıralama en ucuza göre değil, ödediğinin karşılığına göre
            </h2>

            {/*
              Yanına konan cümle KOD GERÇEĞİ: `lib/recommendation/score.ts`
              içinde sponsorluk, öne çıkarma ya da ödemeye bağlı bir alan yok —
              sıralama yalnızca hesaplanan bileşenlerden çıkıyor.

              "Komisyon almıyorum" BİLEREK YAZILMIYOR: o bir iş modeli vaadi ve
              yarın affiliate eklenirse sayfa sessizce yalan söylemeye başlar.
              Aynı gerekçe uygulama içindeki metinde de uygulanmış
              (bkz. lib/chat/conversation.ts).
            */}
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
              Sıralama fiyat, ürün nitelikleri ve satıcı güveni bileşenlerinden
              hesaplanır; sponsorlu yerleşim yoktur. Hesabın nasıl yapıldığını{" "}
              <Link href="/skor" className="text-brand hover:underline">
                skorlama yöntemi sayfasında
              </Link>{" "}
              adım adım yazdık.
            </p>

            <div className="mt-10 grid gap-8 sm:grid-cols-3">
              {OZELLIKLER.map((ozellik) => (
                <div key={ozellik.baslik} className="flex flex-col gap-3.5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-foreground">
                    <ozellik.icon className="size-5" aria-hidden />
                  </span>

                  <h3 className="text-base font-semibold">{ozellik.baslik}</h3>
                  <p className="text-base leading-relaxed text-muted">
                    {ozellik.metin}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/*
            --- Veri kaynağı ---
            Sayfada eskiden yalnızca "Türkiye'deki mağazalar" geçiyordu; somut,
            alıntılanabilir hiçbir bilgi dışarı çıkmıyordu. Oysa bir yanıt
            motoru "fiyatları nereden alıyor" sorusuna ancak yazılı olanı
            söyleyebilir — yazmazsak ya uydurur ya da ürünü hiç anmaz.

            Yeni bir ifşa değil: "Akakçe" adı kullanıcıya ürün kartında ve
            pazaryeri rozetinde zaten gösteriliyor.

            Trendyol'un şu an erişilemediği BİLEREK yazılmıyor: o bizim değil
            karşı tarafın davranışı ve yarın değişebilir. Sayfaya yazılan her
            cümle, değiştiğinde güncellenmesi gereken bir borçtur.
          */}
          <section className="border-t border-border py-16 sm:py-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Fiyatlar nereden geliyor?
            </h2>

            <div className="mt-6 flex max-w-3xl flex-col gap-4">
              <p className="text-base leading-relaxed text-muted">
                Fiyatlar Türkiye&apos;deki fiyat karşılaştırma ve pazaryeri
                kaynaklarından canlı olarak çekilir. Birincil kaynak{" "}
                <strong className="font-medium text-foreground">Akakçe</strong>
                ; erişilemediğinde{" "}
                <strong className="font-medium text-foreground">
                  Hepsiburada
                </strong>{" "}
                ve{" "}
                <strong className="font-medium text-foreground">
                  Amazon TR
                </strong>{" "}
                yedek olarak devreye girer.
              </p>

              <p className="text-base leading-relaxed text-muted">
                Sonuçlar en fazla {ONBELLEK_SAATI} saat önbellekte tutulur ve
                her ürün kartında fiyatın ne zaman alındığı yazar. Akakçe puan
                ve yorum yayımlamadığı için güven sinyali olarak{" "}
                <strong className="font-medium text-foreground">
                  ürünü kaç mağazanın sattığı
                </strong>{" "}
                kullanılır.
              </p>

              <p className="text-base leading-relaxed text-muted">
                Bağlayıcı olan tek fiyat, satıcının sayfasında satın alma anında
                gördüğün fiyattır.
              </p>
            </div>
          </section>

          {/* --- Kullanım hakları --- */}
          <section className="border-t border-border py-16 sm:py-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Ücretsiz, sınırları açık
            </h2>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted">
              Hizmet ücretsiz. Sınırlar, her aramanın gerçek bir maliyeti olduğu
              için var — gizli bir kısıt değil, baştan yazılı bir sayı.
            </p>

            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">Kayıtsız</h3>
                <p className="text-base text-muted">
                  Toplam {GUEST.searches} ürün araması. Sohbet geçmişi tutulmaz.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-2xl border border-brand/30 bg-brand/5 p-6">
                <h3 className="text-base font-semibold">Google ile giriş</h3>
                <p className="text-base text-muted">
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
          <section className="border-t border-border py-16 sm:py-24">
            <div className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-7">
              <div className="flex items-center gap-3">
                <TriangleAlert className="size-5 shrink-0 text-muted" aria-hidden />
                <h2 className="text-base font-semibold">Bilmen gerekenler</h2>
              </div>

              <ul className="flex flex-col gap-3 text-base leading-relaxed text-muted">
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

          {/*
            --- Sık sorulan sorular ---
            AEO açısından sayfanın en değerli bölümü. Sorular pazarlama diliyle
            değil, kullanıcının yapay zekaya YAZDIĞI cümleyle kuruldu; bir yanıt
            motoru soruyu kendi sorusuna benzediği için eşleştiriyor.

            İŞARETLEME YOK ve bu bilinçli. `FAQPage` zengin sonucu Google
            tarafından kaldırıldı (SSS zengin sonuçları yetkili sağlık/kamu
            siteleriyle sınırlandı), `HowTo` da öyle. Ölçülmüş çalışmalar şema
            eklemenin alıntı getirmediğini gösteriyor. Kazanç GÖRÜNÜR METİNDE;
            karşılığı olmayan bir işaretleme eklemek yalnızca bakım borcu olurdu.

            Her cevap KENDİ BAŞINA ayakta duruyor ve ilk cümlesi sorunun
            doğrudan karşılığı — model paragrafı bağlamından kopararak alıyor.
            Metin `lib/seo/faq.ts` içinde tek kaynakta ve sayılar sabitlerden
            okunuyor.

            `<details>` DEĞİL düz başlık+paragraf: katlanmış içeriği bazı
            tarayıcılar düşük ağırlıkla değerlendiriyor ve burada gizlenecek bir
            şey yok — sayfa zaten uzun okunmak için yazıldı.
          */}
          <section className="border-t border-border py-16 sm:py-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Sık sorulan sorular
            </h2>

            <div className="mt-10 flex flex-col gap-9">
              {FAQ.map((giris) => (
                <div key={giris.soru} className="flex max-w-3xl flex-col gap-3">
                  <h3 className="text-lg font-semibold">{giris.soru}</h3>

                  {giris.cevap.map((paragraf) => (
                    <p
                      key={paragraf.slice(0, 40)}
                      className="text-base leading-relaxed text-muted"
                    >
                      {paragraf}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {/* --- Kapanış --- */}
          <section className="border-t border-border py-20 text-center sm:py-24">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Bir şey arıyorsan, anlatarak başla.
            </h2>

            <Link
              href="/sohbet"
              className="group mx-auto mt-8 flex min-h-14 w-fit items-center gap-2.5 rounded-xl bg-brand px-8 text-base font-semibold text-brand-foreground transition-colors hover:bg-brand-hover"
            >
              Sohbeti başlat
              <ArrowRight
                className="size-5 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          </section>
        </main>

        <footer className="border-t border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            {/*
              KİM YAPTI — görünür yazar bilgisi.

              Sayfada yazarı gösteren hiçbir şey yoktu; yalnızca yapılandırılmış
              veride bir `Person` düğümü vardı. Bir yanıt motoru "bunu kim
              yaptı" sorusunu görünür metinden de doğrulayabilmeli — şemadaki
              iddianın sayfada karşılığı yoksa iddia zayıf kalıyor.

              Bağlantılar `rel="me"`: bu öznitelik "bu profil bana ait" demek ve
              şemadaki `sameAs` ile aynı şeyi görünür katmanda söylüyor. İkisi
              birbirini doğruluyor.

              Yeni sekmede açılıyor ve `noopener noreferrer` taşıyor — sitenin
              geri kalanındaki dış bağlantı kuralıyla aynı.
            */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                <Logo size={22} />
                <span className="text-sm text-muted">
                  BioMatch — yapay zeka destekli alışveriş asistanı
                </span>
              </div>

              <p className="text-xs text-muted">
                Geliştiren:{" "}
                <a
                  href="https://projects.bilalgurkansanli.com"
                  rel="me noopener noreferrer"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  Bilal Gürkan Şanlı
                </a>{" "}
                ·{" "}
                <a
                  href="https://github.com/bilalgurkansanli"
                  rel="me noopener noreferrer"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  GitHub
                </a>{" "}
                ·{" "}
                <a
                  href="https://www.linkedin.com/in/bilalgurkansanli"
                  rel="me noopener noreferrer"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  LinkedIn
                </a>
              </p>
            </div>

            {/*
              Alt bilgi bağlantıları `-mx-2` ile hizada kalıyor: dokunma hedefi
              için eklenen yatay dolgu, metnin görsel olarak sağa kaymasına yol
              açmasın diye dışarı doğru geri alınıyor.
            */}
            <nav className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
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
