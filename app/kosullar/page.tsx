import type { Metadata } from "next";

import { PolicyArticle } from "@/components/legal/PolicyArticle";
import { TERMS_OF_USE } from "@/lib/legal/policy";

/**
 * ---------------------------------------------------------------------------
 * /kosullar — Kullanım Şartları
 * ---------------------------------------------------------------------------
 * Gerekçeler `/gizlilik` ile aynı: giriş kapısının dışında ve dizine açık.
 * Google'ın OAuth onay ekranı bu adresi ayrı bir alanda istiyor.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  title: "Kullanım Şartları",
  description:
    "BioMatch ne yapar, ne vaat etmez; fiyatların bağlayıcılığı, yapay zeka " +
    "önerilerinin niteliği ve kullanım hakları.",
  alternates: { canonical: "/kosullar" },
};

export default function KosullarPage() {
  return (
    <PolicyArticle
      document={TERMS_OF_USE}
      other={{ href: "/gizlilik", title: "Gizlilik Politikası" }}
    />
  );
}
