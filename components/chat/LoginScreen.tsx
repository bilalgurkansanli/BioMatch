"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";
import { ArrowRight, History, Search } from "lucide-react";

import { GoogleMark } from "@/components/brand/GoogleMark";
import { Logo } from "@/components/brand/Logo";
import {
  rememberGuestVisit,
  rememberPolicyApproval,
} from "@/lib/auth/gate";
import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import { TIER_LIMITS } from "@/lib/chat/tier";
import { POLICY_DOCUMENTS, type PolicyDocument } from "@/lib/legal/policy";
import { cn } from "@/lib/utils";

import { PolicyDialog } from "./PolicyDialog";
import { IS_AUTH_CONFIGURED, useGoogleSignIn } from "./useGoogleSignIn";

/**
 * ---------------------------------------------------------------------------
 * Giriş ekranı — `/login`
 * ---------------------------------------------------------------------------
 * Sohbetten ÖNCE çıkar, iki seçeneğin ne getirip ne götürdüğünü söyler ve
 * politikaların onayını alır.
 *
 * Neden önce: misafirin tek araması var. Bunu ürün listesini gördükten sonra
 * öğrenmek, kullanıcıya "aslında giriş yapsaydın" demekten farksız — kararı
 * verecek an geçmiş olur. Kısıt, seçimden önce söylenirse kısıttır; sonra
 * söylenirse şikâyet konusu.
 *
 * ---------------------------------------------------------------------------
 * ARTIK KENDİ ADRESİ VAR
 * ---------------------------------------------------------------------------
 * Eskiden bu ekran bir rota değildi: `/` içinde koşullu çizilen bir bileşendi.
 * Adresi olmadığı için paylaşılamıyor, doğrudan açılamıyor ve tarayıcı
 * geçmişinde yer almıyordu. Kapı artık sunucuda (bkz. middleware.ts).
 *
 * ---------------------------------------------------------------------------
 * ONAY, İKİ SEÇENEĞİN DE ÖNÜNDE
 * ---------------------------------------------------------------------------
 * Hem giriş hem misafir yolu onaya bağlı. Yalnızca girişi bağlamak tutarsız
 * olurdu: misafir de sohbet yazıyor ve o metin de aynı şekilde işleniyor.
 *
 * Onay KALICI, ziyaret DEĞİL (bkz. lib/auth/gate.ts). Yani ekran her ziyarette
 * yeniden çıkar — giriş çağrısı işini yapmaya devam eder — ama onay kutusu
 * işaretli gelir. Her ziyarette yeniden onay istemek, onayı bir tıklama
 * alışkanlığına çevirirdi.
 * ---------------------------------------------------------------------------
 */

interface LoginScreenProps {
  /**
   * Kullanıcı politikaları DAHA ÖNCE onayladı mı?
   *
   * SUNUCUDAN geliyor (bkz. app/login/page.tsx): çerezi sunucu okuyup prop
   * olarak veriyor. İstemcide okunsaydı kutu ilk karede boş çizilir, sonra
   * kendiliğinden işaretlenirdi — kullanıcının vermediği bir onayın verilmiş
   * gibi belirmesi.
   */
  initiallyApproved: boolean;
}

const GUEST_SEARCHES = TIER_LIMITS.guest.searches;
const MEMBER_SEARCHES = TIER_LIMITS.member.searches;

export function LoginScreen({ initiallyApproved }: LoginScreenProps) {
  const router = useRouter();
  const { signIn, isPending } = useGoogleSignIn();

  const [isApproved, setApproved] = useState(initiallyApproved);
  const [openDocument, setOpenDocument] = useState<PolicyDocument | null>(null);
  const [isEntering, setEntering] = useState(false);

  /**
   * Onay, DEVAM EDİLDİĞİ AN kaydedilir — kutu işaretlendiği an değil.
   *
   * İşaretleyip vazgeçen kullanıcı onay vermiş sayılmaz; kaydı kutuya bağlamak,
   * yarım kalmış bir kararı kalıcılaştırmak olurdu.
   */
  const handleGuest = () => {
    if (!isApproved || isEntering) return;

    setEntering(true);
    rememberPolicyApproval();
    rememberGuestVisit();

    /**
     * Çerezler yazıldıktan SONRA gidiliyor: yönlendirmeyi sunucu yapıyor ve
     * çerezleri göremezse kullanıcıyı buraya geri gönderir.
     */
    // Hedef `/sohbet`: `/` artık tanıtım sayfası, kullanıcı ise sohbete geliyor.
    router.push("/sohbet");
  };

  const handleSignIn = () => {
    if (!isApproved || isPending) return;

    /**
     * Onay giriş AKIŞINDAN ÖNCE yazılıyor: tarayıcı Google'a gidiyor ve
     * döndüğünde bu bileşen artık ekranda olmayabilir. Sonraya bırakılsaydı
     * onay kaybolurdu.
     */
    rememberPolicyApproval();
    signIn();
  };

  const isBusy = isPending || isEntering;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background px-4 py-8">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          {/*
            Giriş ekranındaki logo başlıktakinden BELİRGİN olarak büyük (56 →
            96). Sebep ikisinin farklı iş yapması: başlıktaki logo bir gezinme
            işareti, burada ise kullanıcının siteyle ilk karşılaşması ve
            ekranda onunla yarışan başka bir görsel yok.

            96 üst sınıra yakın seçildi: altındaki içerik (başlık, açıklama,
            onay, iki düğme, iki katman kartı ve bilgilendirme paragrafı)
            mobilde zaten uzun. Daha büyük bir logo, kullanıcının karar
            vereceği düğmeleri katlamanın altına iter.
          */}
          <Logo size={96} />

          <h1 className="mt-4 text-xl font-semibold">BioMatch</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Ne aradığını anlat, sana en uygun ürünleri fiyat/performans sırasına
            göre bulayım.
          </p>
        </div>

        {/*
          --- ONAY ---
          Seçeneklerin ÜSTÜNDE. Altına konsaydı kullanıcı düğmeleri önce görür,
          onayı sonra fark ederdi; oysa okumasını istediğimiz şey kararından
          önce gelmeli.
        */}
        <div className="mt-7 rounded-xl border border-border bg-surface p-3">
          <div className="flex items-start gap-2.5">
            {/*
              Gerçek bir `<input type="checkbox">`: klavye, ekran okuyucu ve
              form davranışı bedava geliyor. Elle çizilmiş bir kutu bunların
              hepsini yeniden yazmayı gerektirirdi.
            */}
            <input
              id="policy-approval"
              type="checkbox"
              checked={isApproved}
              onChange={(event) => setApproved(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-brand"
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="policy-approval"
                className="cursor-pointer text-[13px] leading-relaxed"
              >
                Aşağıdaki metinleri okudum ve onaylıyorum.
              </label>

              {/*
                Metin adları DÜĞME, etiketin içinde değil.

                Etiketin içine konsaydı iki sorun birden doğardı: etiketin
                içinde ikinci bir etkileşimli öğe bulunması (ekran okuyucular
                için belirsiz) ve bir metni okumak için tıklayan kullanıcının
                farkında olmadan onay kutusunu değiştirmesi.
              */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {POLICY_DOCUMENTS.map((policy) => (
                  <button
                    key={policy.id}
                    type="button"
                    onClick={() => setOpenDocument(policy)}
                    className={cn(
                      "rounded text-[13px] font-medium text-brand underline underline-offset-2",
                      "transition-colors hover:text-brand-hover",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                    )}
                  >
                    {policy.title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          {/*
            Giriş seçeneği ÖNCE geliyor ve vurgulu. Tavsiye edilen yol bu: daha
            çok hak, kaydedilen geçmiş. Sıralamayı tersine çevirmek, önerdiğimiz
            seçeneği ikinci sıraya koymak olurdu.
          */}
          {IS_AUTH_CONFIGURED ? (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={!isApproved || isBusy}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-4 py-3 text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GoogleMark />
              {isPending ? "Yönlendiriliyor…" : "Google ile Giriş Yap"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleGuest}
            disabled={!isApproved || isBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-foreground"
          >
            {isEntering ? "Açılıyor…" : "Misafir olarak devam et"}
            {isEntering ? null : <ArrowRight className="size-4" aria-hidden />}
          </button>
        </div>

        {/*
          Düğmeler NEDEN kapalı olduğunu söylüyor.

          `role="status"`: kutu klavyeyle de işaretlenebiliyor ve bu satır o
          anda kayboluyor. Duyurulmasaydı ekran okuyucu kullanıcısı düğmelerin
          açıldığını hiçbir şekilde öğrenemezdi.
        */}
        {!isApproved ? (
          <p role="status" className="mt-2.5 text-center text-xs text-muted">
            Devam etmek için yukarıdaki onayı vermen gerekiyor.
          </p>
        ) : null}

        {/* --- Karşılaştırma --- */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Card
            title="Misafir"
            tone="muted"
            rows={[
              {
                icon: <Search className="size-3.5" aria-hidden />,
                text: `Toplam ${GUEST_SEARCHES} ürün araması`,
              },
              {
                icon: <History className="size-3.5" aria-hidden />,
                text: "Sohbet geçmişi tutulmaz",
              },
            ]}
          />

          <Card
            title="Google ile giriş"
            tone="brand"
            rows={[
              {
                icon: <Search className="size-3.5" aria-hidden />,
                text: `Günde ${MEMBER_SEARCHES} ürün araması`,
              },
              {
                icon: <History className="size-3.5" aria-hidden />,
                text: "Sohbetlerin kaydedilir",
              },
            ]}
          />
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
          Misafir olarak devam edersen sohbet geçmişin bulunmaz ve{" "}
          <strong className="font-medium text-foreground">
            yalnızca {GUEST_SEARCHES} kez
          </strong>{" "}
          ürün araması yapabilirsin — bu hak yenilenmez. Ürün listesini
          gördükten sonra devam etmek için giriş yapman gerekir. Kaydedilen
          sohbetler {CHAT_RETENTION_DAYS} gün sonra otomatik silinir.
        </p>
      </div>

      <PolicyDialog
        document={openDocument}
        onClose={() => setOpenDocument(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------

interface CardProps {
  title: string;
  tone: "muted" | "brand";
  rows: { icon: React.ReactNode; text: string }[];
}

function Card({ title, tone, rows }: CardProps) {
  return (
    <div
      className={
        tone === "brand"
          ? "rounded-xl border border-brand/40 bg-brand/5 p-3"
          : "rounded-xl border border-border bg-surface p-3"
      }
    >
      <p className="text-xs font-semibold">{title}</p>

      <ul className="mt-2 flex flex-col gap-1.5">
        {rows.map((row) => (
          <li
            key={row.text}
            className="flex items-start gap-2 text-[11px] leading-relaxed text-muted"
          >
            <span className="mt-0.5 shrink-0">{row.icon}</span>
            {row.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
