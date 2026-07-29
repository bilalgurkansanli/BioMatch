"use client";

import Script from "next/script";

import { CLARITY_PROJECT_ID } from "@/lib/analytics/consent";

import { useConsent } from "./useConsent";

/**
 * ---------------------------------------------------------------------------
 * Microsoft Clarity — oturum kaydı ve ısı haritası
 * ---------------------------------------------------------------------------
 * YALNIZCA kullanıcı analitik çerezlerini kabul ettiyse yüklenir. Bileşen
 * onaysızken `null` döndürür, yani `<script>` etiketi DOM'a hiç girmez —
 * Microsoft'a tek bir istek bile gitmez.
 *
 * Clarity neden seçildi (PostHog / Hotjar yerine):
 *
 *   * Ücretsiz ve TRAFİK SINIRI YOK. PostHog'un ücretsiz katmanı ayda 5.000
 *     kayıtla, Hotjar günde 35 oturumla sınırlı; ikisi de bu projenin kâr
 *     amacı gütmeyen bütçesine oturmuyor.
 *   * İstenen şey "mouse hareketine kadar" — Clarity'nin asıl işi bu: oturum
 *     tekrarı, tıklama/kaydırma ısı haritası, öfke tıklaması ve ölü tıklama
 *     tespiti hazır geliyor.
 *
 * MASKELEME iki yerden gelir ve İKİSİ DE gerekli:
 *
 *   1. Bu koddan — sohbet akışı ve giriş alanı `data-clarity-mask` ile
 *      işaretli (bkz. components/chat/ChatContainer.tsx).
 *   2. Clarity panelinden — Settings > Masking, "Strict" seçilmeli.
 *
 * Neden önemli: kullanıcı bu siteye ne aradığını yazıyor. Maskesiz kayıtta
 * Microsoft'a "hamilelik testi", "işitme cihazı" gibi doğrudan kişiyi ele veren
 * aramalar akardı. Sohbet metinleri zaten kendi veritabanımızda duruyor
 * (bkz. prisma/schema.prisma, Message) — aynı veriyi bir de üçüncü tarafa
 * göndermenin karşılığı yok. Maskeleme ısı haritalarını ve tıklama akışını
 * bozmuyor; kaybedilen tek şey, zaten görmemiz gerekmeyen metnin kendisi.
 *
 * Maskeleme kodla TAM olarak zorlanamıyor: Clarity'nin varsayılan modu panelden
 * yönetiliyor ve JS API'sinde bunu değiştiren desteklenen bir çağrı yok. Bu
 * yüzden öznitelik + panel ayarı birlikte kullanılıyor; panel ayarı
 * unutulursa öznitelikler yine de sohbetin kendisini korur.
 * ---------------------------------------------------------------------------
 */

export function Analytics() {
  const { consent } = useConsent();

  if (!CLARITY_PROJECT_ID || consent !== "accepted") return null;

  return (
    <Script
      /**
       * KİMLİK "clarity" OLAMAZ.
       *
       * HTML'de `id` verilen her element, `window` üzerinde aynı adla bir
       * global olarak da erişilebilir hâle gelir (adlandırılmış erişim). Bu
       * etiketin kimliği "clarity" olduğunda `window.clarity`, Clarity'nin
       * kuyruk fonksiyonu değil BU SCRIPT ELEMENTİ oluyordu.
       *
       * Aşağıdaki kod parçası da tam olarak buna takılıyordu:
       *
       *   c[a] = c[a] || function(){...}   // zaten "dolu" -> atama yapılmıyor
       *   window.clarity("consent")        // TypeError: not a function
       *
       * Teşhisi zor bir hataydı: kod parçası Microsoft'un resmî hâli, tek
       * başına doğru; hatayı yaratan şey bizim ona verdiğimiz kimlikti.
       */
      id="ms-clarity"
      /**
       * `afterInteractive`: sayfa etkileşime hazır olduktan sonra yüklenir.
       * `beforeInteractive` olsaydı analitik, kullanıcının ilk mesajını
       * yazabilmesinin ÖNÜNE geçerdi — ölçmek için ölçtüğümüz şeyi
       * yavaşlatmak.
       */
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        __html: `
          (function(c,l,a,r,i,t,y){
            c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
            t=l.createElement(r);t.async=1;
            t.src="https://www.clarity.ms/tag/"+i;
            y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
          })(window,document,"clarity","script","${CLARITY_PROJECT_ID}");
          window.clarity("consent");
        `,
      }}
    />
  );
}
