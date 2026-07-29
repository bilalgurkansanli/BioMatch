/**
 * ---------------------------------------------------------------------------
 * Tercih çelişkisi testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:filter
 *
 * Canlıda yaşanan hata: kullanıcı "kulak üstü" seçti, listede kulak içi
 * kulaklıklar çıktı. Sebep, tercih filtresinin `TAG_RULES` sözlüğüne bağlı
 * olması ve o sözlükte yalnızca elle yazılmış dört kategorinin bulunmasıydı —
 * LLM üretimi her kategoride filtre sessizce hiçbir şey yapmıyordu.
 *
 * `contradictsAnswers` sözlüğe ihtiyaç duymaz; planın kendi seçenek
 * etiketlerini kullanır. Bu testin işi o davranışı sabitlemek.
 * ---------------------------------------------------------------------------
 */

import { contradictsAnswers } from "../lib/products/query";
import type { CategoryPlan } from "../lib/chat/plan";

const plan: CategoryPlan = {
  key: "kablosuz-kulaklik",
  label: "kablosuz kulaklık",
  searchTerm: "kablosuz kulaklık",
  keywords: ["kulaklık"],
  source: "llm",
  questions: [
    {
      id: "form",
      prompt: "Hangi tip kulaklık tercih edersin?",
      options: [
        { label: "Kulak üstü (daha konforlu, daha iyi ses)", value: "overear" },
        { label: "Kulak içi (taşıması kolay)", value: "inear" },
        { label: "Farketmez", value: "any" },
      ],
    },
  ],
};

let failures = 0;

function check(label: string, title: string, answers: Record<string, string>, expected: boolean): void {
  const actual = contradictsAnswers(title, plan, answers);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(52)}` +
      (ok ? "" : ` beklenen=${expected} gelen=${actual}`),
  );
}

console.log("\n=== 'Kulak üstü' seçildi — kulak içi ELENMELİ ===");

// Canlıda kullanıcıya gösterilen gerçek başlıklar.
check(
  "JBL Reflect Aero TWS ... Kulak İçi",
  "JBL Reflect Aero TWS Kablosuz Kulak İçi Bluetooth Kulaklık",
  { form: "overear" },
  true,
);
check(
  "Ugreen Hitune T6 ... Kulak İçi",
  "Ugreen Hitune T6 Magic ANC TWS Kulak İçi Bluetooth Kulaklık",
  { form: "overear" },
  true,
);

console.log("\n=== 'Kulak üstü' seçildi — kulak üstü KALMALI ===");

check(
  "Philips ... Kulak Üstü",
  "Philips TAA4216BK Kablosuz Kulak Üstü Bluetooth Kulaklık",
  { form: "overear" },
  false,
);
check(
  "Anker SoundCore ... Kulak Üstü",
  "Anker SoundCore Q21i NC Kulak Üstü Bluetooth Kulaklık",
  { form: "overear" },
  false,
);

console.log("\n=== Belirsizlik: eleme YOK ===");

/**
 * Başlık hiçbir seçenekten söz etmiyorsa karar veremeyiz. "Bilinmiyor" ile
 * "uyuşmuyor" aynı şey değildir — canlı veride başlıklar her özelliği yazmaz.
 */
check(
  "başlık tip belirtmiyor",
  "Sony WH-1000XM5 Bluetooth Kulaklık",
  { form: "overear" },
  false,
);
check(
  "başlıkta İKİSİ de geçiyor",
  "Kulak Üstü ve Kulak İçi Set Bluetooth Kulaklık",
  { form: "overear" },
  false,
);
check("cevap verilmemiş", "JBL Kulak İçi Bluetooth Kulaklık", {}, false);
check(
  "'Farketmez' seçilmiş",
  "JBL Kulak İçi Bluetooth Kulaklık",
  { form: "any" },
  false,
);

console.log("\n=== Ters yön ===");

check(
  "'Kulak içi' seçildi — kulak üstü elenir",
  "Philips TAA4216BK Kablosuz Kulak Üstü Bluetooth Kulaklık",
  { form: "inear" },
  true,
);

// ---------------------------------------------------------------------------
// TEK KELİMELİK seçenekler — eskiden tamamen atlanıyordu
// ---------------------------------------------------------------------------

/**
 * Klavye, açığın en net göründüğü kategori: seçenek etiketleri parantez
 * atıldıktan sonra tek kelimeye iniyor ("Mekanik", "Membran", "Ofis",
 * "Oyuncu"). Eski kural tek kelimeleri hiç değerlendirmediği için "ofis
 * klavyesi" diyen kullanıcıya oyuncu klavyesi göstermeyi engelleyen HİÇBİR
 * başlık kontrolü yoktu.
 */
const keyboardPlan: CategoryPlan = {
  key: "klavye",
  label: "klavye",
  searchTerm: "klavye",
  keywords: ["klavye"],
  source: "llm",
  questions: [
    {
      id: "usage",
      prompt: "Nerede kullanacaksın?",
      options: [
        { label: "Ofis (sessiz, günlük yazı)", value: "office" },
        { label: "Oyuncu (hızlı tepki, RGB)", value: "gaming" },
        { label: "Farketmez", value: "any" },
      ],
    },
    {
      id: "switch",
      prompt: "Tuş tipi?",
      options: [
        { label: "Membran (sessiz, uygun fiyat)", value: "membrane" },
        { label: "Mekanik (net tuş hissi)", value: "mechanical" },
        { label: "Farketmez", value: "any" },
      ],
    },
  ],
};

function checkKeyboard(
  label: string,
  title: string,
  answers: Record<string, string>,
  expected: boolean,
): void {
  const actual = contradictsAnswers(title, keyboardPlan, answers);
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(52)}` +
      (ok ? "" : ` beklenen=${expected} gelen=${actual}`),
  );
}

console.log("\n=== 'Ofis' seçildi — OYUNCU klavyesi ELENMELİ ===");

checkKeyboard(
  "Corsair ... Oyuncu Klavyesi",
  "Corsair K70 Core RGB Kablolu Mekanik Oyuncu Klavyesi",
  { usage: "office" },
  true,
);
checkKeyboard(
  "'Oyuncu' çekimli hâli de yakalanır",
  "Redragon Kumara K552 Oyuncu Klavyesi Türkçe Q",
  { usage: "office" },
  true,
);

console.log("\n=== 'Membran' seçildi — MEKANİK ELENMELİ ===");

checkKeyboard(
  "başlıkta 'Mekanik'",
  "Logitech G413 TKL SE Kablolu Mekanik Klavye",
  { switch: "membrane" },
  true,
);
checkKeyboard(
  "'Mekanik' çekimli hâli",
  "Asus ROG Strix Scope Mekaniği Güçlü Klavye",
  { switch: "membrane" },
  true,
);

console.log("\n=== Yanlış eleme OLMAMALI ===");

checkKeyboard(
  "ofis seçildi, başlık nötr",
  "A4 Tech KM-720 Q Kablolu Klavye",
  { usage: "office" },
  false,
);
checkKeyboard(
  "ofis seçildi, başlıkta 'ofis' var",
  "Logitech MX Keys Ofis Klavyesi",
  { usage: "office" },
  false,
);
checkKeyboard(
  "oyuncu seçildi, oyuncu klavyesi kalır",
  "Corsair K70 Core RGB Kablolu Mekanik Oyuncu Klavyesi",
  { usage: "gaming" },
  false,
);

/**
 * KELİME SINIRI: "ofis" araması "profesyonel" içinde eşleşmemeli. Eşleşseydi
 * oyuncu seçen kullanıcının önündeki profesyonel ürünler haksız yere elenirdi.
 */
checkKeyboard(
  "'ofis' kelimesi başka kelimenin içinde geçmez",
  "Razer Profesyonel Oyuncu Klavyesi",
  { usage: "gaming" },
  false,
);

console.log(
  failures === 0
    ? "\n✓ Tüm kontroller geçti.\n"
    : `\n✗ ${failures} kontrol başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
