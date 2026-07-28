/**
 * ---------------------------------------------------------------------------
 * Kategori eşleştirme testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:category
 *
 * Buradaki asıl mesele Türkçe ünsüz yumuşaması. LLM anahtar kelimeyi sözlük
 * biçiminde üretiyor ("gözlük"), pazaryeri başlıkları ekli hâlini kullanıyor
 * ("Gözlüğü"). Bu ikisini eşleştiremeyen bir süzgeç, canlıda 32 üründen 31'ini
 * sessizce eliyordu — kullanıcı tek ürünlük bir liste görüyor, hiçbir yerde de
 * hata görünmüyordu. Sessiz olduğu için test şart.
 * ---------------------------------------------------------------------------
 */

import { matchesCategory } from "../lib/products/scrapers/parse";

let failures = 0;

function check(
  label: string,
  keywords: string[],
  title: string,
  expected: boolean,
): void {
  const actual = matchesCategory(keywords, title);
  const ok = actual === expected;
  if (!ok) failures++;

  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(52)}` +
      (ok ? "" : ` beklenen=${expected} gelen=${actual}`),
  );
}

// ---------------------------------------------------------------------------
// 1. Ünsüz yumuşaması — bu testin var olma sebebi
// ---------------------------------------------------------------------------

console.log("\n=== Ünsüz yumuşaması (k→ğ, p→b, t→d, ç→c) ===");

const GOZLUK = ["gözlük", "deniz", "yüzme"];

// Akakçe'den gelen gerçek başlıklar (2026-07-28).
check("gözlük -> Gözlüğü", GOZLUK, "Cressi Planet Yüzücü Gözlüğü", true);
check(
  "gözlük -> Gözlüğü (uzun başlık)",
  GOZLUK,
  "Bestway Explora Essential Mask 22039 Çocuk Yüzücü Gözlüğü",
  true,
);
check(
  "düz 'deniz' de tutmalı",
  GOZLUK,
  "Nabaiji Yüzücü Gözlüğü Deniz Havuz Gözlüğü L",
  true,
);
check("gözlük -> Gözlükleri", GOZLUK, "Arena Yüzücü Gözlükleri Mavi", true);
check("kitap -> Kitabı", ["kitap"], "Sefiller Kitabı Ciltli", true);
check("çocuk -> Çocuğu", ["çocuk"], "Çocuğu Için Oyuncak Set", true);

// ---------------------------------------------------------------------------
// 2. Yumuşamayan kelimeler bozulmamalı
// ---------------------------------------------------------------------------

console.log("\n=== Yumuşamayan kelimeler ===");

check("deniz (z ile biter)", ["deniz"], "Deniz Simidi Şişme", true);
check("yüzme (ünlü ile biter)", ["yüzme"], "Yüzme Havuzu Bonesi", true);
check("mouse", ["mouse"], "Logitech G502 Kablosuz Oyuncu Mouse", true);

// ---------------------------------------------------------------------------
// 3. Kısa kelimeler kırpılmamalı
// ---------------------------------------------------------------------------

console.log("\n=== Kısa kelime koruması ===");

/**
 * "top" kırpılsaydı "to" kalırdı ve neredeyse her başlıkta geçerdi
 * ("Otomatik", "Fotoğraf"…). Dört harften kısa kelimeye dokunulmuyor.
 */
check("top kırpılmaz — alakasız başlık", ["top"], "Otomatik Fotoğraf Çerçevesi", false);

/**
 * Kırpma olmadan da tutar: "Topu" zaten "top" ile başlıyor. Kısa kelimelerde
 * ek almış hâl çoğunlukla kökü aynen içerdiği için kırpmaya gerek yok — asıl
 * risk gereksiz kırpmanın ürettiği yanlış eşleşmeydi, o da yukarıda korunuyor.
 */
check("top -> Topu (kırpmasız tutar)", ["top"], "Adidas Futbol Topu 5 Numara", true);

// ---------------------------------------------------------------------------
// 4. Alakasız ürün elenmeli
// ---------------------------------------------------------------------------

console.log("\n=== Eleme ===");

check("hiçbir anahtar tutmuyor", GOZLUK, "Bosch Şarjlı Matkap 18V", false);
check("aksesuar tuzağı: kılıf", ["gözlük"], "Yüzücü Gözlüğü Kılıfı Silikon", false);
check("aksesuar tuzağı: mouse pad", ["mouse"], "Razer Goliathus Mouse Pad XL", false);
check("anahtar yoksa eleme yok", [], "Herhangi Bir Ürün", true);

// ---------------------------------------------------------------------------
// 5. Çok kelimeli anahtar — HEPSİ geçmeli
// ---------------------------------------------------------------------------

console.log("\n=== Çok kelimeli anahtar ===");

check(
  "iki kelime de var",
  ["deniz gözlüğü"],
  "Bestway Çocuk Deniz Gözlüğü Mavi",
  true,
);
check(
  "yalnızca biri var -> eşleşmez",
  ["deniz gözlüğü"],
  "Cressi Planet Yüzücü Gözlüğü",
  false,
);
check(
  "çok kelimeli tutmaz ama tek kelimeli anahtar tutar",
  ["deniz gözlüğü", "gözlük"],
  "Cressi Planet Yüzücü Gözlüğü",
  true,
);

console.log(
  failures === 0
    ? "\n✓ Tüm kontroller geçti.\n"
    : `\n✗ ${failures} kontrol başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
