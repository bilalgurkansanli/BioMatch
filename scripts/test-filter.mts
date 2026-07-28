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

console.log(
  failures === 0
    ? "\n✓ Tüm kontroller geçti.\n"
    : `\n✗ ${failures} kontrol başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
