/**
 * ---------------------------------------------------------------------------
 * Cevap çözümleme ve döngü koruması — testler
 * ---------------------------------------------------------------------------
 * Kullanım: npm run test:answer
 *
 * İki ayrı hatayı birden koruyor (gözlemlendi 2026-07-29):
 *
 *   1. "ikisi de mk" cevabı seçenek listesinde olmadığı için çözülemiyor,
 *      soru cevapsız sayılıyor ve AYNEN tekrar soruluyordu.
 *   2. Cevap çözülemediğinde asistan aynı metni harfi harfine tekrar basıyor;
 *      kullanıcı ne anlaşılmadığını öğrenemiyor ve çıkış yolu bulamıyordu.
 *
 * Bu dosya LLM'e GİTMEZ: saf fonksiyonları doğrudan çağırır. Kural yolu zaten
 * modelin erişilemediği durumda tek savunma, dolayısıyla asıl test edilmesi
 * gereken yol da bu.
 * ---------------------------------------------------------------------------
 */

import {
  MAX_ANSWER_MISSES,
  NO_PREFERENCE,
  applyUnderstanding,
  pendingQuestion,
  questionMessage,
  type ConversationState,
} from "../lib/chat/conversation";
import type { CategoryPlan, PlanQuestion } from "../lib/chat/plan";
import type { Understanding } from "../lib/chat/understand";
import { saysNoPreference } from "../lib/chat/understand";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;

  console.log(
    `${ok ? "✓" : "✗"} ${label}` +
      (ok ? "" : `\n    beklenen: ${JSON.stringify(expected)}\n    gelen   : ${JSON.stringify(actual)}`),
  );
}

// ---------------------------------------------------------------------------
// Sahne
// ---------------------------------------------------------------------------

const USAGE: PlanQuestion = {
  id: "usage",
  prompt: "Mouse'u ne için kullanacaksın?",
  options: [
    { label: "Oyun oynamak", value: "gaming" },
    { label: "Genel çalışma ve gezinti", value: "office" },
  ],
};

const SHAPE: PlanQuestion = {
  id: "shape",
  prompt: "Hangi şekil daha rahat geliyor?",
  options: [
    { label: "Standart", value: "standard" },
    { label: "Ergonomik", value: "ergonomic" },
  ],
};

const PLAN: CategoryPlan = {
  key: "mouse",
  label: "kablosuz mouse",
  searchTerm: "kablosuz mouse",
  keywords: ["mouse"],
  questions: [USAGE, SHAPE],
  source: "curated",
};

function freshState(): ConversationState {
  return {
    id: "test",
    productCategory: "mouse",
    plan: PLAN,
    budgetMin: null,
    budgetMax: null,
    preferences: {},
    shownIds: [],
    excludedBrands: [],
    searchDepth: 0,
    requestedCount: null,
    lastRecommendations: [],
    missedAnswers: 0,
  };
}

/** Cevabı çözülememiş bir tur — sayacı artıran durum. */
const MISSED: Understanding = {
  intent: "shopping",
  categoryLabel: null,
  budgetMin: null,
  budgetMax: null,
  budgetIrrelevant: false,
  answer: null,
  refinement: "none",
  excludeBrand: null,
  requestedCount: null,
  question: null,
  source: "rules",
};

// ---------------------------------------------------------------------------
// 1) "Tercihim yok" ifadeleri tanınıyor mu?
// ---------------------------------------------------------------------------

console.log("\n--- Tercihsizlik kalıpları ---");

for (const phrase of [
  "ikisi de mk",
  "İkisi de olur",
  "her ikisi",
  "farketmez",
  "fark etmez benim için",
  "sen seç",
  "bilmiyorum",
  "hepsi",
]) {
  check(`"${phrase}" -> tercihsizlik`, saysNoPreference(phrase), true);
}

// Yanlış pozitif olmamalı: bunlar gerçek tercihler.
for (const phrase of [
  "oyun için",
  "hepsi kablosuz olsun",
  "ergonomik olsun",
]) {
  check(`"${phrase}" -> tercihsizlik DEĞİL`, saysNoPreference(phrase), false);
}

// ---------------------------------------------------------------------------
// 2) Tercihsizlik cevabı soruyu KAPATIYOR mu?
// ---------------------------------------------------------------------------

console.log("\n--- Tercihsizlik soruyu kapatır ---");

{
  const state = freshState();
  check("başlangıçta bekleyen soru: usage", pendingQuestion(state)?.id, "usage");

  const after = applyUnderstanding(
    state,
    { ...MISSED, answer: NO_PREFERENCE },
    USAGE,
    null,
  );

  check("cevap kaydedildi", after.preferences.usage, NO_PREFERENCE);
  check("sıradaki soruya geçildi", pendingQuestion(after)?.id, "shape");
  check("sayaç sıfır", after.missedAnswers, 0);
}

// ---------------------------------------------------------------------------
// 3) Döngü koruması
// ---------------------------------------------------------------------------

console.log("\n--- Döngü koruması ---");

{
  // 1. kaçırma: soru hâlâ bekliyor ama mesaj DEĞİŞİYOR.
  const first = applyUnderstanding(freshState(), MISSED, USAGE, null);
  check("1. kaçırma -> sayaç 1", first.missedAnswers, 1);
  check("1. kaçırma -> soru hâlâ usage", pendingQuestion(first)?.id, "usage");

  const repeated = questionMessage(first, USAGE);
  const original = questionMessage(freshState(), USAGE);

  check(
    "mesaj AYNEN tekrarlanmıyor",
    repeated.content === original.content,
    false,
  );
  check(
    "anlaşılmadığı söyleniyor",
    repeated.content.startsWith("Bunu tam anlayamadım."),
    true,
  );
  check(
    "seçenekler metnin içinde yazılı",
    repeated.content.includes("Oyun oynamak / Genel çalışma ve gezinti"),
    true,
  );
  check(
    "çıkış yolu sunuluyor",
    repeated.quickReplies.includes("Farketmez"),
    true,
  );

  // 2. kaçırma: eşiğe gelindi, soru ATLANIYOR.
  const second = applyUnderstanding(first, MISSED, USAGE, null);
  check(`2. kaçırma (eşik ${MAX_ANSWER_MISSES}) -> soru atlandı`, second.preferences.usage, NO_PREFERENCE);
  check("2. kaçırma -> sıradaki soru", pendingQuestion(second)?.id, "shape");
  check("2. kaçırma -> sayaç sıfırlandı", second.missedAnswers, 0);
}

// ---------------------------------------------------------------------------
// 4) Sayaç MEŞRU turlarda artmamalı
// ---------------------------------------------------------------------------

console.log("\n--- Sayaç yanlış yere artmıyor ---");

{
  const base = applyUnderstanding(freshState(), MISSED, USAGE, null);
  check("ön koşul: sayaç 1", base.missedAnswers, 1);

  // Kullanıcı bilgi sordu — cevap vermedi ama akış ilerledi.
  const asking = applyUnderstanding(
    base,
    { ...MISSED, question: "Ergonomik ne demek?" },
    USAGE,
    null,
  );
  check("bilgi sorusu sayacı sıfırlar", asking.missedAnswers, 0);

  // Kullanıcı bütçe söyledi — soruyu cevaplamadı ama bir şey söyledi.
  const budget = applyUnderstanding(
    base,
    { ...MISSED, budgetMax: 2500 },
    USAGE,
    null,
  );
  check("bütçe beyanı sayacı sıfırlar", budget.missedAnswers, 0);

  // Soru sorulmamışken sayaç hiç artmamalı.
  const noQuestion = applyUnderstanding(freshState(), MISSED, null, null);
  check("bekleyen soru yokken sayaç 0", noQuestion.missedAnswers, 0);
}

console.log(
  failures === 0
    ? "\nTüm testler geçti.\n"
    : `\n${failures} test BAŞARISIZ.\n`,
);

process.exit(failures === 0 ? 0 : 1);
