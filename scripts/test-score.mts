/**
 * ---------------------------------------------------------------------------
 * Tekilleştirme testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:score
 *
 * Buradaki denge kırılgan ve iki yönde de sessizce bozulabiliyor:
 *   ÇOK GEVŞEK  -> aynı ürünün beş rengi "beş farklı öneri" diye gösterilir
 *   ÇOK SIKI    -> gerçekten farklı ürünler tek ürüne iner
 *
 * İkincisi canlıda yaşandı: üç ayrı numaralı yüzme gözlüğü (-2,5 / -9 / -2)
 * tek ürüne indi ve kullanıcı 3 yerine 1 ürün gördü. Hiçbir yerde hata
 * görünmedi — bu yüzden test şart.
 * ---------------------------------------------------------------------------
 */

import { scoreProducts } from "../lib/recommendation/score";
import type { CatalogProduct } from "../lib/products/catalog";

let failures = 0;

function product(name: string, price = 1000, brand: string | null = null): CatalogProduct {
  return {
    externalId: `${name}-${price}`,
    marketplace: "HEPSIBURADA",
    name,
    brand,
    category: "test",
    price,
    rating: null,
    reviewCount: 0,
    sellerCount: 5,
    inStock: true,
    imageUrl: null,
    productUrl: "https://example.com",
    specs: {},
    tags: [],
  };
}

function check(label: string, names: string[], expected: number): void {
  const actual = scoreProducts(names.map((n) => product(n))).length;
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(50)}` +
      (ok ? "" : ` beklenen=${expected} gelen=${actual}`),
  );
}

console.log("\n=== AYRI kalması gerekenler ===");

// Canlıda yaşanan hata: numara ürünün kendisidir, varyantı değil.
check(
  "gözlük numarası (-2.5 / -9 / -2)",
  [
    "Mad Wave Envy Numaralı Yüzme Gözlüğü (-2.5)",
    "Mad Wave Envy Numaralı Yüzme Gözlüğü (-9)",
    "Mad Wave Kadın Envy Numaralı Yüzme Gözlüğü(-2) Kauçuk Malzeme",
  ],
  3,
);
check(
  "kişi kapasitesi",
  ["Bestway 2 Kişilik Kamp Çadırı", "Bestway 4 Kişilik Kamp Çadırı"],
  2,
);
check(
  "model numarası",
  ["Bestway 98022 Çocuk Deniz Gözlüğü", "Bestway 22039 Çocuk Deniz Gözlüğü"],
  2,
);
check(
  "farklı model kodu",
  ["Logitech G305 Kablosuz Oyuncu Mouse", "Logitech G502 Kablosuz Oyuncu Mouse"],
  2,
);

console.log("\n=== BİRLEŞMESİ gerekenler ===");

check(
  "yalnızca renk farkı",
  ["Cressi Planet Yüzücü Gözlüğü Siyah", "Cressi Planet Yüzücü Gözlüğü Mavi"],
  1,
);
check(
  "satıcı adı öne eklenmiş",
  [
    "The One Junior Buğu Önleyici Yüzme Gözlüğü",
    "Misda Store The One Junior Buğu Önleyici Yüzme Gözlüğü",
  ],
  1,
);

/**
 * Sayı YALNIZCA birinde varsa fark sayılmaz: satıcı model numarasını
 * yazmamış olabilir. Bu bir eksiklik, ayrı ürün işareti değil.
 */
check(
  "sayı tek tarafta -> kelime kapsamasına düşer",
  ["Arena The One Mask Yüzücü Gözlüğü", "Arena The One Mask 0031481 Yüzücü Gözlüğü"],
  1,
);

console.log(
  failures === 0
    ? "\n✓ Tüm kontroller geçti.\n"
    : `\n✗ ${failures} kontrol başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
