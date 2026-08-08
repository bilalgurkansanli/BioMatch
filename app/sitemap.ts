import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/**
 * ---------------------------------------------------------------------------
 * /sitemap.xml
 * ---------------------------------------------------------------------------
 * ÜÇ SATIR VAR ve bu, sitenin şeklinin doğrudan sonucu: dizine girmesi istenen
 * adresler ana sayfa ve iki politika sayfası. Geri kalan her şey ya kişiye ait
 * (`/c/`, `/s/`), ya kapının kendisi (`/login`), ya da sayfa değil (`/api/`) —
 * hepsi `robots.txt` içinde kapalı (bkz. app/robots.ts).
 *
 * Politika sayfaları dizine AÇIK ve bu bilinçli: Google'ın OAuth onay ekranı
 * gizlilik politikası için bir adres istiyor ve o adresi isteyen taraf giriş
 * yapmış bir kullanıcı değil, dışarıdan bakan bir denetçi. Kapatılsalardı
 * verilecek bağlantı da olmazdı.
 *
 * Site haritasının buradaki asıl işi yine de "hangi sayfalar var" demek değil,
 * KANONİK ALAN ADINI bildirmek. Aynı içerik birden fazla adresten (Vercel
 * önizleme adresi, `www` olan ve olmayan) erişilebiliyorsa arama motoru
 * hangisinin asıl olduğunu buradan öğreniyor.
 *
 * `lastModified` BİLEREK YOK. Her derlemede `new Date()` yazmak, içerik hiç
 * değişmediği hâlde "sayfa güncellendi" demek olurdu — arama motoruna
 * söylenebilecek en işe yaramaz şey, sürekli tekrarlanan yanlış bir tarihtir.
 *
 * Politika sayfalarının önceliği daha DÜŞÜK: gerçekten aranan sayfa ana sayfa.
 * `changeFrequency` de `yearly` — metin değiştiğinde `POLICY_VERSION` artıyor
 * ve o, tarayıcıya haftalık bir söz vermekten daha dürüst bir işaret.
 * ---------------------------------------------------------------------------
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();

  return [
    {
      url: `${base}/`,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${base}/gizlilik`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${base}/kosullar`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
