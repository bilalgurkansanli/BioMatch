/**
 * ---------------------------------------------------------------------------
 * Soru ayrımı testi
 * ---------------------------------------------------------------------------
 * Kullanıcı seçim yapmak yerine soru sorduğunda sistem bunu SEÇİM sanmamalı.
 *
 * Gerçek hata (2026-07-28, ekran görüntüsüyle bildirildi): "Yarı otomatik ve
 * tam otomatik arasındaki fark nedir?" mesajı içinde seçenek etiketleri
 * geçtiği için seçim sanıldı, kullanıcı adına yanlış tercih kaydedildi ve
 * soru hiç yanıtlanmadan bir sonraki soruya geçildi.
 *
 * Bu testin iki yönü de kritik:
 *   * Soruları kaçırmak -> hata geri gelir
 *   * Cevapları soru sanmak -> kullanıcı hiçbir seçim yapamaz (daha kötü)
 *
 * Kullanım: npm run test:question
 * ---------------------------------------------------------------------------
 */

import { __understandInternals } from "../lib/chat/understand";

const { detectQuestion, normalizeText } = __understandInternals;

let failures = 0;

function check(label: string, message: string, expected: boolean): void {
  const actual = detectQuestion(normalizeText(message));
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(12)} "${message}"${ok ? "" : `  <<< beklenen=${expected} gelen=${actual}`}`,
  );
}

console.log("\n=== SORU sayılmalı ===");

for (const message of [
  "Yarı otomatik ve tam otomatik arasındaki fark nedir?",
  "Tam otomatik ne demek",
  "DPI ne işe yarar?",
  "Hangisi bakımı daha kolay?",
  "Bu ikisi arasında ne fark var",
  "Neden daha pahalı?",
  "Nasıl temizleniyor?",
  "Kablosuz mu daha iyi?",
  "Hangisini önerir misin",
  "Bunun anlamı ne?",
]) {
  check("soru", message, true);
}

console.log("\n=== CEVAP sayılmalı (yanlış pozitif olmamalı) ===");

for (const message of [
  // Hızlı yanıt düğmelerinin gönderdiği tam etiketler
  "Tam otomatik",
  "Espresso/yarı otomatik",
  "Filtre/damla kahve",
  "Oyun için",
  "Kablosuz",
  "Farketmez",
  "Bütçe — uygun fiyat",
  "Dengeli olsun",
  "Performans — en iyisi",
  "Bütçem esnek, farketmez",
  "1-2 kişi",
  // Serbest metin cevaplar
  "2500 TL civarı",
  "Oyuncu mouse arıyorum",
  "Kablosuz kulaklık lazım",
  "Başkalarını göster",
  "Logitech olmasın",
  // "fark" kökü taşıyan ama soru olmayanlar — kalıbın en riskli yeri
  "Farketmez, sen seç",
  "Fark etmez",
]) {
  check("cevap", message, false);
}

console.log(
  `\n${failures === 0 ? "TÜM TESTLER GEÇTİ" : `${failures} TEST BAŞARISIZ`}\n`,
);

process.exit(failures === 0 ? 0 : 1);
