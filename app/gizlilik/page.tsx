import type { Metadata } from "next";

import { PolicyArticle } from "@/components/legal/PolicyArticle";
import { PRIVACY_POLICY } from "@/lib/legal/policy";

/**
 * ---------------------------------------------------------------------------
 * /gizlilik — Gizlilik Politikası
 * ---------------------------------------------------------------------------
 * GİRİŞ KAPISININ DIŞINDA ve bu şart: kapı yalnızca `/` ile `/c/` yollarını
 * kapsıyor (bkz. middleware.ts). Politikayı kapının arkasına koymak, onay
 * vermek için okunması gereken metni onay vermeden görünmez kılmak olurdu.
 *
 * DİZİNE AÇIK — sitedeki üç açık adresten biri (bkz. app/robots.ts). Google'ın
 * OAuth onay ekranı bu adresi istiyor ve isteyen taraf giriş yapmış bir
 * kullanıcı değil, Google'ın denetçisi.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  title: "Gizlilik Politikası",
  description:
    "BioMatch hangi verileri işliyor, neden işliyor, nereye gönderiyor ve " +
    "ne kadar süre saklıyor.",
  alternates: { canonical: "/gizlilik" },
};

export default function GizlilikPage() {
  return (
    <PolicyArticle
      document={PRIVACY_POLICY}
      other={{ href: "/kosullar", title: "Kullanım Şartları" }}
    />
  );
}
