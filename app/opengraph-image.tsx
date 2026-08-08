import { ImageResponse } from "next/og";

/**
 * ---------------------------------------------------------------------------
 * Paylaşım görseli — bağlantı gönderildiğinde görünen kart
 * ---------------------------------------------------------------------------
 * WhatsApp, X, LinkedIn ve Slack bağlantıyı bu görselle çiziyor. Görsel yokken
 * paylaşılan bağlantı çıplak bir adres olarak görünüyordu.
 *
 * ---------------------------------------------------------------------------
 * NEDEN ÜRETİLİYOR, NEDEN HAZIR BİR PNG DEĞİL
 * ---------------------------------------------------------------------------
 * Elle çizilmiş bir PNG her metin değişikliğinde yeniden çizim işi demek ve o
 * iş çoğunlukla yapılmıyor — görsel, siteyle çelişen eski bir vaadi aylarca
 * taşıyor. Burada metin koddan geliyor, yani başlık değiştiğinde kart da
 * değişiyor.
 *
 * Derleme sırasında BİR KEZ üretilip statik olarak sunuluyor; her paylaşımda
 * yeniden çizilmiyor.
 *
 * ---------------------------------------------------------------------------
 * DIŞ KAYNAK YOK
 * ---------------------------------------------------------------------------
 * Ne uzak bir font ne de uzak bir görsel çağrılıyor. İkisi de derlemeyi ağa
 * bağımlı kılar ve ağ o an takılırsa derleme sessizce görselsiz kalırdı.
 * Logo, `public/brand` altındaki dosya yerine düz SVG olarak çiziliyor —
 * `ImageResponse` içinde yerel dosya okumak ek bir okuma adımı ve ek bir
 * kırılma noktası demek.
 *
 * Sistem fontu kullanılıyor: Türkçe karakterler (ş, ğ, İ) her ortamda çıksın.
 * ---------------------------------------------------------------------------
 */

export const alt = "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı";

/** Açılış grafiğinin standart ölçüsü; küçük kartlarda da düzgün kırpılıyor. */
export const size = { width: 1200, height: 630 };

export const contentType = "image/png";

/** Koyu tema jetonları (bkz. app/globals.css) — kart her yerde koyu çiziliyor. */
const RENK = {
  zemin: "#07100e",
  yuzey: "#0d1a17",
  cizgi: "#1d3a31",
  metin: "#e8f1ed",
  soluk: "#8aa79c",
  marka: "#2dd4a7",
};

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: RENK.zemin,
          padding: "72px 80px",
          fontFamily: "sans-serif",
        }}
      >
        {/*
          Marka satırı. Logo, `public/brand/logo.png` yerine ELLE çizilmiş bir
          işaret: uzak/yerel dosya okumak derlemeye ikinci bir kırılma noktası
          eklerdi ve bu ölçekte kazancı yok.
        */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 72,
              height: 72,
              borderRadius: 20,
              background: RENK.marka,
              color: "#04211a",
              fontSize: 44,
              fontWeight: 700,
            }}
          >
            B
          </div>
          <div
            style={{
              display: "flex",
              color: RENK.metin,
              fontSize: 40,
              fontWeight: 700,
              letterSpacing: -0.5,
            }}
          >
            BioMatch
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div
            style={{
              display: "flex",
              color: RENK.metin,
              fontSize: 62,
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: -1.5,
              maxWidth: 940,
            }}
          >
            Ne aradığını anlat, en uygun ürünü bulayım.
          </div>

          <div
            style={{
              display: "flex",
              color: RENK.soluk,
              fontSize: 30,
              lineHeight: 1.4,
              maxWidth: 900,
            }}
          >
            Fiyat/performans sırasına göre öneri. Türkiye&apos;deki mağazaların
            fiyatları karşılaştırılır.
          </div>
        </div>

        {/*
          Alt şerit — ürünün ne YAPTIĞINI söyleyen üç kısa etiket. Sayı ya da
          iddia içermiyor: "en ucuz" gibi bir söz kartta kalıcı olurdu ama
          uygulamada garanti edilmiyor (bkz. lib/legal/policy.ts).
        */}
        <div
          style={{
            display: "flex",
            gap: 16,
            borderTop: `2px solid ${RENK.cizgi}`,
            paddingTop: 28,
          }}
        >
          {["Sohbetle anlat", "Fiyat/performans skoru", "Mağaza karşılaştırma"].map(
            (etiket) => (
              <div
                key={etiket}
                style={{
                  display: "flex",
                  background: RENK.yuzey,
                  border: `2px solid ${RENK.cizgi}`,
                  borderRadius: 999,
                  padding: "12px 26px",
                  color: RENK.marka,
                  fontSize: 24,
                  fontWeight: 600,
                }}
              >
                {etiket}
              </div>
            ),
          )}
        </div>
      </div>
    ),
    size,
  );
}
