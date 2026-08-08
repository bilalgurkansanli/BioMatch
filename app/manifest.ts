import type { MetadataRoute } from "next";

import { THEME_COLORS } from "@/lib/theme";

/**
 * ---------------------------------------------------------------------------
 * /manifest.webmanifest — ana ekrana eklenebilir sürüm
 * ---------------------------------------------------------------------------
 * Uygulamanın ağırlık merkezi mobil: kullanıcı market gezerken telefonundan
 * fiyat soruyor. Manifest, tarayıcının "Ana ekrana ekle" önerisini açıyor ve
 * eklenen kısayolu adres çubuğu olmadan, kendi penceresinde başlatıyor.
 *
 * ---------------------------------------------------------------------------
 * `display: "standalone"` — SEÇİLDİ, `fullscreen` DEĞİL
 * ---------------------------------------------------------------------------
 * `fullscreen` durum çubuğunu da gizler; saat ve pil göstergesi kaybolur.
 * Alışveriş sırasında açılan bir uygulamada bu, kullanıcıdan bir şey ALIP
 * karşılığında hiçbir şey vermemek olurdu. `standalone` tarayıcı arayüzünü
 * kaldırıyor ama sistem çubuğunu bırakıyor.
 *
 * ---------------------------------------------------------------------------
 * `start_url` KÖK, `/login` DEĞİL
 * ---------------------------------------------------------------------------
 * Kapıyı sunucu yönetiyor (bkz. middleware.ts): onay verilmemişse `/` zaten
 * `/login`e yönlendiriliyor. Kısayolu doğrudan giriş ekranına bağlamak, onayı
 * çoktan vermiş kullanıcıyı her açılışta gereksiz bir adıma sokardı.
 *
 * `id` ayrıca yazılıyor: tarayıcı uygulamayı bu değerle tanıyor. Verilmezse
 * `start_url` kimlik yerine geçiyor ve ileride onu değiştirmek, kullanıcının
 * ana ekranındakini GÜNCELLEMEK yerine İKİNCİ bir kısayol oluştururdu.
 * ---------------------------------------------------------------------------
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "BioMatch — Yapay Zeka Destekli Alışveriş Asistanı",
    /** Ana ekranda ikonun altına sığması gereken kısa ad. */
    short_name: "BioMatch",
    description:
      "Ne aradığını anlat; fiyat/performans sırasına göre en uygun ürünleri " +
      "bulayım. Türkiye'deki mağazaların fiyatlarını karşılaştırır.",
    lang: "tr",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    /**
     * Açılış zemini KOYU temanın zemini. Uygulama açılırken bir kare boyunca
     * bu renk görünüyor; beyaz bırakılsaydı koyu temada açılan uygulama her
     * seferinde beyaz bir parlamayla başlardı.
     */
    background_color: THEME_COLORS.dark,
    theme_color: THEME_COLORS.dark,
    orientation: "portrait",
    categories: ["shopping", "utilities"],
    /**
     * İkonlar `app/icon.png` ve `app/apple-icon.png` DEĞİL, `public/brand`
     * altındaki dosyalar: manifest mutlak/kök göreli bir yol istiyor ve
     * Next'in dosya konvansiyonuyla ürettiği ikonların adresi derlemeye özel
     * bir karma taşıyor (`/icon.png?abc123`). Manifeste yazılan yol sabit
     * olmalı.
     *
     * `purpose: "maskable"` ANDROID İÇİN ŞART: o platform ikonu daireye,
     * kareye ya da damla biçimine kırpıyor. İşaretlenmezse sistem ikonun
     * etrafına beyaz bir kutu koyuyor ve koyu zeminli logo, ortasında beyaz
     * bir kart duran bir leke gibi görünüyor.
     */
    icons: [
      { src: "/brand/logo-icon.png", sizes: "512x512", type: "image/png" },
      {
        src: "/brand/logo-icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
