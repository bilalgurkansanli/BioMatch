/**
 * ---------------------------------------------------------------------------
 * Akakçe filtre eşleme testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:akfilter
 *
 * Sabitlediği kural: kullanıcının seçtiği özellik Akakçe'de karşılığı varsa
 * MUTLAKA bulunmalı, karşılığı yoksa ASLA yanlış bir filtreye eşlenmemeli.
 *
 * İkincisi birincisinden önemli. Eşleşme bulunamazsa akış filtresiz kategori
 * sayfasına düşüyor ve alt katmanlar devreye giriyor — kayıp sınırlı. Ama
 * YANLIŞ eşleşme, kullanıcıyı istemediği ürün sınıfına götürür ve bu tam
 * olarak engellemeye çalıştığımız hata ("ofis klavyesi istedim, oyuncu
 * klavyesi geldi").
 * ---------------------------------------------------------------------------
 */

import { matchAkakceFilter } from "../lib/products/akakce-filter";
import type { AkakceFilterGroup } from "../lib/products/scrapers/akakce";
import type { CategoryPlan } from "../lib/chat/plan";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(56)}` +
      (ok ? "" : ` beklenen=${JSON.stringify(expected)} gelen=${JSON.stringify(actual)}`),
  );
}

/** Akakçe /kulaklik.html sayfasından ALINAN gerçek filtreler (2026-07-29). */
const HEADPHONE_GROUPS: AkakceFilterGroup[] = [
  {
    group: "Türü",
    options: [
      { label: "Kulak İçi", urlForm: "kulak-ici-kulaklik" },
      { label: "Kulak Üstü", urlForm: "kulak-ustu-kulaklik" },
    ],
  },
  {
    group: "Bağlantı Türü",
    options: [
      { label: "Kablolu", urlForm: "kablolu-kulaklik" },
      { label: "Kablolu / Kablosuz", urlForm: "kablolu-kablosuz-kulaklik" },
    ],
  },
  {
    group: "Mikrofon Seçeneği",
    options: [
      { label: "Mikrofonlu", urlForm: "mikrofonlu" },
      { label: "Mikrofonsuz", urlForm: "mikrofonsuz" },
    ],
  },
];

function headphonePlan(): CategoryPlan {
  return {
    key: "kulaklik",
    label: "kulaklık",
    searchTerm: "kulaklık",
    keywords: ["kulaklık"],
    source: "llm",
    questions: [
      {
        id: "form",
        prompt: "Hangi tip?",
        options: [
          { label: "Kulak üstü (daha konforlu)", value: "overear" },
          { label: "Kulak içi (taşıması kolay)", value: "inear" },
          { label: "Farketmez", value: "any" },
        ],
      },
      {
        id: "mic",
        prompt: "Mikrofon?",
        options: [
          { label: "Mikrofonlu", value: "mic" },
          { label: "Mikrofonsuz", value: "nomic" },
          { label: "Farketmez", value: "any" },
        ],
      },
    ],
  };
}

const plan = headphonePlan();

console.log("\n=== Doğru eşleşmeler ===");

check(
  "kulak üstü seçildi -> kulak-ustu-kulaklik",
  matchAkakceFilter(plan, { form: "overear" }, HEADPHONE_GROUPS)?.urlForm,
  "kulak-ustu-kulaklik",
);

check(
  "kulak içi seçildi -> kulak-ici-kulaklik",
  matchAkakceFilter(plan, { form: "inear" }, HEADPHONE_GROUPS)?.urlForm,
  "kulak-ici-kulaklik",
);

check(
  "parantezli etiket temizleniyor",
  matchAkakceFilter(plan, { form: "inear" }, HEADPHONE_GROUPS)?.group,
  "Türü",
);

check(
  "mikrofonlu -> mikrofonlu",
  matchAkakceFilter(plan, { mic: "mic" }, HEADPHONE_GROUPS)?.urlForm,
  "mikrofonlu",
);

console.log("\n=== 'Mikrofonsuz' ile 'Mikrofonlu' KARIŞMAMALI ===");

/*
  Kritik: "mikrofonsuz" ile "mikrofonlu" birbirinin öneki DEĞİL ama çok
  benzer. Gevşek bir eşleştirici ikisini karıştırıp kullanıcıya tam tersini
  gösterirdi.
*/
check(
  "mikrofonsuz -> mikrofonsuz (mikrofonlu DEĞİL)",
  matchAkakceFilter(plan, { mic: "nomic" }, HEADPHONE_GROUPS)?.urlForm,
  "mikrofonsuz",
);

console.log("\n=== 'Kablosuz' -> 'Kablolu / Kablosuz'a DÜŞMEMELİ ===");

/*
  Akakçe'de saf "Kablosuz" seçeneği YOK; olan "Kablolu / Kablosuz", yani "her
  ikisini de destekleyen ürünler". Kullanıcı kablosuz isterken oraya düşmek,
  kablolu ürünleri de listeye sokmak demek.
*/
const wirelessPlan: CategoryPlan = {
  ...plan,
  questions: [
    {
      id: "conn",
      prompt: "Bağlantı?",
      options: [
        { label: "Kablosuz", value: "wireless" },
        { label: "Kablolu", value: "wired" },
        { label: "Farketmez", value: "any" },
      ],
    },
  ],
};

check(
  "kablosuz -> eşleşme YOK (yanlışa düşmektense filtresiz)",
  matchAkakceFilter(wirelessPlan, { conn: "wireless" }, HEADPHONE_GROUPS),
  null,
);

check(
  "kablolu -> kablolu-kulaklik (tam eşleşme var)",
  matchAkakceFilter(wirelessPlan, { conn: "wired" }, HEADPHONE_GROUPS)?.urlForm,
  "kablolu-kulaklik",
);

console.log("\n=== 'Farketmez' filtreye çevrilmez ===");

check(
  "farketmez -> null",
  matchAkakceFilter(plan, { form: "any" }, HEADPHONE_GROUPS),
  null,
);

check(
  "cevap yok -> null",
  matchAkakceFilter(plan, {}, HEADPHONE_GROUPS),
  null,
);

check(
  "Akakçe filtresi yok -> null",
  matchAkakceFilter(plan, { form: "inear" }, []),
  null,
);

console.log("\n=== Soru sırası: ilk eşleşen kazanır ===");

/*
  İki cevap da eşleşiyor. URL tek filtre taşıdığı için biri seçilmeli ve bu
  PLANDAKİ SIRA olmalı — plan soruları önemliden önemsize üretiyor.
*/
check(
  "form + mic birlikte -> form kazanır",
  matchAkakceFilter(plan, { form: "inear", mic: "mic" }, HEADPHONE_GROUPS)?.urlForm,
  "kulak-ici-kulaklik",
);

console.log(
  failures === 0
    ? "\n✓ Tüm filtre eşleme testleri geçti.\n"
    : `\n✗ ${failures} test başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
