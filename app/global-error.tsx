"use client";

/**
 * ---------------------------------------------------------------------------
 * Kök hata sınırı — kök düzenin KENDİSİ patladığında
 * ---------------------------------------------------------------------------
 * `app/error.tsx` sayfaların hatasını yakalıyor ama kök düzenin (`layout.tsx`)
 * içinde oluşan bir hatayı yakalayamıyor: o sınır düzenin İÇİNDE yaşıyor, düzen
 * çizilemediğinde kendisi de çizilemiyor. Bu dosya tam olarak o boşluk için var
 * ve düzenin YERİNE geçiyor.
 *
 * ---------------------------------------------------------------------------
 * NEDEN TAILWIND SINIFI YOK, NEDEN `<html>` ELLE YAZILIYOR
 * ---------------------------------------------------------------------------
 * Kök düzenin yerine geçtiği için `<html>` ve `<body>` etiketlerini kendisi
 * kurmak ZORUNDA — düzen çizilmediğine göre onları kuran kimse kalmıyor.
 *
 * Aynı sebeple stil de elde: tema jetonları (`bg-background` vb.) ve fontlar
 * `layout.tsx` üzerinden geliyor. Sınıf adı yazmak, tam da hiçbir stilin
 * yüklenmediği anda stile güvenmek olurdu; ekran okunaksız çıkardı. Satır içi
 * stil burada bir taviz değil, tek doğru yol.
 *
 * Tema `prefers-color-scheme` ile: kullanıcının SEÇİMİ `localStorage`'da ve onu
 * okuyan script de düzenle birlikte gitti. İşletim sistemi tercihi, hiçbir şey
 * bilmemekten iyi bir tahmin.
 *
 * BU EKRAN NEREDEYSE HİÇ GÖRÜLMEZ ve öyle olması gerekiyor. Görüldüğünde de
 * uygulama hakkında hiçbir varsayım yapamıyor; bu yüzden tek şey öneriyor:
 * sayfayı yenilemek.
 * ---------------------------------------------------------------------------
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="tr">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: "48px 24px",
          textAlign: "center",
          font: '15px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif',
          background: "#0b0b0c",
          color: "#f4f4f5",
        }}
      >
        {/*
          Açık tema karşılığı. Satır içi stil `@media` kuralı taşıyamıyor, bu
          yüzden tek bir `<style>` bloğu: iki temayı da desteklemenin bu
          bağlamdaki tek yolu.
        */}
        <style>{`
          @media (prefers-color-scheme: light) {
            body { background: #ffffff !important; color: #18181b !important; }
            .biomatch-muted { color: #52525b !important; }
            .biomatch-action {
              background: #18181b !important;
              color: #fafafa !important;
            }
          }
        `}</style>

        <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>
          Uygulama açılamadı
        </h1>

        <p
          className="biomatch-muted"
          style={{ maxWidth: 460, margin: 0, color: "#a1a1aa" }}
        >
          Beklenmeyen bir hata oluştu ve sayfa yüklenemedi. Sohbet geçmişin
          etkilenmedi. Sayfayı yenilemek çoğu zaman yetiyor.
        </p>

        <button
          type="button"
          onClick={reset}
          className="biomatch-action"
          style={{
            border: "none",
            borderRadius: 8,
            padding: "10px 18px",
            fontSize: 14,
            fontWeight: 500,
            cursor: "pointer",
            background: "#fafafa",
            color: "#18181b",
          }}
        >
          Sayfayı yenile
        </button>

        {error.digest ? (
          <p
            className="biomatch-muted"
            style={{ margin: 0, fontSize: 12, color: "#a1a1aa" }}
          >
            Hata kodu: <code>{error.digest}</code>
          </p>
        ) : null}
      </body>
    </html>
  );
}
