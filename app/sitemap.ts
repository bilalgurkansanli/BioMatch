import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/**
 * ---------------------------------------------------------------------------
 * /sitemap.xml
 * ---------------------------------------------------------------------------
 * TEK SATIR VAR ve bu bir eksiklik değil, sitenin şeklinin doğrudan sonucu:
 * dizine girmesi istenen tek adres ana sayfa. Geri kalan her şey ya kişiye ait
 * (`/c/`, `/s/`), ya kapının kendisi (`/login`), ya da sayfa değil (`/api/`) —
 * hepsi `robots.txt` içinde kapalı (bkz. app/robots.ts).
 *
 * O hâlde neden var: site haritasının asıl işi burada "hangi sayfalar var"
 * demek değil, KANONİK ALAN ADINI bildirmek. Aynı içerik birden fazla adresten
 * (Vercel önizleme adresi, `www` olan ve olmayan) erişilebiliyorsa arama motoru
 * hangisinin asıl olduğunu buradan öğreniyor.
 *
 * `lastModified` BİLEREK YOK. Her derlemede `new Date()` yazmak, içerik hiç
 * değişmediği hâlde "sayfa güncellendi" demek olurdu — arama motoruna
 * söylenebilecek en işe yaramaz şey, sürekli tekrarlanan yanlış bir tarihtir.
 * Ürün sayfaları eklendiğinde bu alan gerçek bir değerle geri gelmeli.
 * ---------------------------------------------------------------------------
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${siteUrl()}/`,
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
