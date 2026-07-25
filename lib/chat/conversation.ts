import { formatPrice } from "@/lib/utils";
import type { ConversationStage, RecommendedProduct } from "@/types/chat";

import type { CategoryPlan, PlanQuestion } from "./plan";
import type { Understanding } from "./understand";

/**
 * ---------------------------------------------------------------------------
 * Sohbet durum makinesi
 * ---------------------------------------------------------------------------
 * Akış tek bir kurala indirgenmiştir: "eksik olan ilk bilgiyi sor."
 *
 *   ürün yok                -> PRODUCT_TYPE   (ne arıyorsun?)
 *   plan sorusu eksik       -> PRIORITIES     (kategoriye özel sorular)
 *   öncelik eksik           -> PRIORITIES     (bütçe mi performans mı?)
 *   bütçe eksik             -> PRIORITIES     (ne kadar ayırıyorsun?)
 *   hepsi tamam             -> RECOMMENDATION (ürünleri getir, skorla, öner)
 *
 * Aşama durumdan TÜRETİLİR; saklanan bir aşama değişkeninin gerçekle tutarsız
 * kalma riski yoktur.
 *
 * Kategoriye özel sorular artık kodda sabit değil — `CategoryPlan` içinde
 * gelir (küratörlü ya da LLM üretimi, bkz. plan.ts). Asistanın metinleri
 * yine şablondur: sorular deterministik ve test edilebilir olmalı.
 * ---------------------------------------------------------------------------
 */

/** Sohbetin kalıcı hâli — `ChatSession` satırının uygulama içi karşılığı. */
export interface ConversationState {
  id: string;
  /** Normalize kategori anahtarı ("deniz-gozlugu"). */
  productCategory: string | null;
  /** Kategoriye ait plan: etiket, arama terimi, sorular. */
  plan: CategoryPlan | null;
  budgetMin: number | null;
  budgetMax: number | null;
  /** Plan sorularının cevapları + "priority" ve "budget" anahtarları. */
  preferences: Record<string, string>;
}

/** Her kategoride sorulan ortak öncelik sorusu. */
const PRIORITY_QUESTION: PlanQuestion = {
  id: "priority",
  prompt: "Seçerken hangisi senin için daha ağır basıyor?",
  options: [
    { label: "Bütçe — uygun fiyat", value: "budget" },
    { label: "Dengeli olsun", value: "balanced" },
    { label: "Performans — en iyisi", value: "performance" },
  ],
};

/**
 * Bütçe sorusu. Serbest metinle de cevaplanabildiği için seçenekler yalnızca
 * hızlı yanıt olarak sunulur; asıl çözümleme `understand()` içinde yapılır.
 */
const BUDGET_QUESTION: PlanQuestion = {
  id: "budget",
  prompt: "Bütçen ne kadar? Rakam yazabilirsin (örn. 2500 TL).",
  options: [{ label: "Bütçem esnek, farketmez", value: "any" }],
};

/**
 * Kategori sorulurken gösterilen ÖRNEKLER — kısıtlama değil.
 * Kullanıcı bunların dışında her ürünü arayabilir.
 */
const CATEGORY_EXAMPLES = [
  "Kablosuz kulaklık",
  "Deniz gözlüğü",
  "Robot süpürge",
  "Kamp sandalyesi",
];

// ---------------------------------------------------------------------------
// Durum sorguları
// ---------------------------------------------------------------------------

/**
 * Cevaplanmayı bekleyen ilk soruyu döndürür; hepsi cevaplandıysa null.
 * Sıra: plana özel sorular -> öncelik -> bütçe.
 */
export function pendingQuestion(state: ConversationState): PlanQuestion | null {
  if (!state.plan) return null;

  for (const question of state.plan.questions) {
    if (!state.preferences[question.id]) return question;
  }

  if (!state.preferences[PRIORITY_QUESTION.id]) return PRIORITY_QUESTION;

  const budgetKnown =
    state.budgetMin !== null ||
    state.budgetMax !== null ||
    state.preferences[BUDGET_QUESTION.id] === "any";

  if (!budgetKnown) return BUDGET_QUESTION;

  return null;
}

/**
 * `preferences` içinden YALNIZCA ürün filtresi olabilecek anahtarları süzer.
 *
 * Bu bag "priority" ve "budget" gibi akış kontrol değerlerini de taşır; bunlar
 * hiçbir ürünün etiketi değildir ve filtreye verilirse tüm ürünleri elerler.
 */
export function productFilters(state: ConversationState): Record<string, string> {
  if (!state.plan) return {};

  const filters: Record<string, string> = {};
  for (const question of state.plan.questions) {
    const answer = state.preferences[question.id];
    if (answer) filters[question.id] = answer;
  }

  return filters;
}

/** Aşamayı durumdan türetir. */
export function stageFor(state: ConversationState): ConversationStage {
  if (!state.plan) return "PRODUCT_TYPE";
  return pendingQuestion(state) ? "PRIORITIES" : "RECOMMENDATION";
}

// ---------------------------------------------------------------------------
// Durum geçişi
// ---------------------------------------------------------------------------

/**
 * Çıkarım sonucunu duruma uygular ve YENİ bir durum nesnesi döndürür.
 *
 * @param asked    Bu mesaj gönderilmeden önce sorulmuş olan soru.
 * @param newPlan  Kategori değiştiyse yeni plan (route tarafından üretilir);
 *                 değişmediyse null.
 */
export function applyUnderstanding(
  state: ConversationState,
  understanding: Understanding,
  asked: PlanQuestion | null,
  newPlan: CategoryPlan | null,
): ConversationState {
  const preferences = { ...state.preferences };

  if (asked && understanding.answer) {
    preferences[asked.id] = understanding.answer;
  }

  if (understanding.budgetIrrelevant) {
    preferences[BUDGET_QUESTION.id] = "any";
  }

  /**
   * Kategori değişirse (kullanıcı "aslında kulaklık bakıyorum" derse) o
   * kategoriye ait cevaplar geçersizdir — yalnızca kategoriden bağımsız
   * alanlar (öncelik, bütçe) taşınır.
   */
  const categoryChanged =
    newPlan !== null && newPlan.key !== state.productCategory;

  const carriedPreferences = categoryChanged
    ? Object.fromEntries(
        Object.entries(preferences).filter(([key]) =>
          [PRIORITY_QUESTION.id, BUDGET_QUESTION.id].includes(key),
        ),
      )
    : preferences;

  return {
    id: state.id,
    productCategory: newPlan ? newPlan.key : state.productCategory,
    plan: newPlan ?? state.plan,
    budgetMin: understanding.budgetMin ?? state.budgetMin,
    budgetMax: understanding.budgetMax ?? state.budgetMax,
    preferences: carriedPreferences,
  };
}

// ---------------------------------------------------------------------------
// Asistan metinleri
// ---------------------------------------------------------------------------

/**
 * Ürün sorulduğunda gösterilen mesaj.
 *
 * @param failedToUnderstand Kullanıcı bir şey yazdı ama ürün çözülemediyse true.
 */
export function categoryPrompt(failedToUnderstand: boolean): {
  content: string;
  quickReplies: string[];
} {
  return {
    content: failedToUnderstand
      ? "Ne aradığını tam çözemedim. Ürün adını yazar mısın? Örneğin:"
      : "Hangi ürünü arıyorsun? Ürün adını yazman yeterli.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/** Konu dışı mesajlara verilen yanıt — rol sınırını nazikçe hatırlatır. */
export function offTopicMessage(): { content: string; quickReplies: string[] } {
  return {
    content:
      "Ben yalnızca alışveriş konusunda yardımcı olabiliyorum: ürün bulup " +
      "fiyat/performans karşılaştırması yapıyorum.\n\n" +
      "Aradığın bir ürün varsa adını yazman yeterli.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/** Yasa dışı/zararlı ürün taleplerine verilen yanıt. */
export function disallowedMessage(): { content: string; quickReplies: string[] } {
  return {
    content:
      "Bu ürün için yardımcı olamam. Yasal olarak satılabilen ürünlerde " +
      "elimden geleni yaparım.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/** Bekleyen soruyu mesaja çevirir. */
export function questionMessage(
  state: ConversationState,
  question: PlanQuestion,
): { content: string; quickReplies: string[] } {
  const plan = state.plan;

  // İlk soruyu sorarken kategoriyi teyit et; kullanıcı yanlış anlaşılmayı
  // hemen fark etsin.
  const isFirstQuestion =
    plan !== null &&
    plan.questions.length > 0 &&
    question.id === plan.questions[0].id;

  const prefix = isFirstQuestion && plan ? `Harika, ${plan.label} bakıyoruz. ` : "";

  return {
    content: `${prefix}${question.prompt}`,
    quickReplies: question.options.map((option) => option.label),
  };
}

/** Bütçe özetini insan diline çevirir. */
function describeBudget(state: ConversationState): string | null {
  const { budgetMin, budgetMax } = state;

  if (budgetMin !== null && budgetMax !== null) {
    return `${formatPrice(budgetMin)} – ${formatPrice(budgetMax)} arası`;
  }
  if (budgetMax !== null) return `${formatPrice(budgetMax)} altı`;
  if (budgetMin !== null) return `${formatPrice(budgetMin)} üstü`;
  return null;
}

/** Tavsiye mesajını kurar. */
export function recommendationMessage(
  state: ConversationState,
  recommendations: RecommendedProduct[],
  relaxed: "none" | "preferences" | "budget",
): { content: string; quickReplies: string[] } {
  const label = state.plan?.label ?? "ürün";

  if (recommendations.length === 0) {
    return {
      content:
        `Bu kriterlere uyan ${label} bulamadım. Bütçeyi biraz esnetmeyi veya ` +
        `tercihleri değiştirmeyi dener misin?`,
      quickReplies: ["Bütçemi artırayım", "Başka ürün arayayım"],
    };
  }

  const budget = describeBudget(state);
  const lines: string[] = [];

  switch (relaxed) {
    case "preferences":
      lines.push(
        `Tercihlerinin tamamına uyan ${label} çıkmadı, bu yüzden bütçene sadık ` +
          `kalıp en yakın seçenekleri getirdim.`,
      );
      break;
    case "budget":
      lines.push(
        `Bütçene uyan ${label} bulamadım, o yüzden bütçe filtresini kaldırdım. ` +
          `İşte kategorideki en iyi seçenekler:`,
      );
      break;
    default:
      lines.push(
        budget
          ? `${budget} bütçeyle senin için en iyi ${recommendations.length} ${label} bunlar:`
          : `Senin için en iyi ${recommendations.length} ${label} bunlar:`,
      );
  }

  /**
   * `fetchProducts` üst bütçeye küçük bir tolerans tanır. Bundan yararlanan bir
   * ürün listeye girdiyse bunu söylemek zorundayız — aksi halde kullanıcı
   * "3.000 TL altı" isteyip 3.149 TL'lik ürün görür.
   */
  const overBudget =
    state.budgetMax !== null &&
    recommendations.some((product) => product.price > state.budgetMax!);

  if (overBudget) {
    lines.push(
      "",
      "Not: Listede bütçeni bir miktar aşan seçenek var — fiyat/performansta " +
        "belirgin şekilde öne çıktığı için dahil ettim.",
    );
  }

  lines.push(
    "",
    "Sıralama fiyat, yorum puanı ve yorum sayısını birlikte değerlendiren " +
      "fiyat/performans skoruna göre yapıldı.",
  );

  return {
    content: lines.join("\n"),
    quickReplies: ["Daha ucuzları göster", "Bütçemi artırayım", "Başka ürün arayayım"],
  };
}

/** Kullanıcının sohbeti sıfırlamak istediğini anlar. */
export function isResetRequest(message: string): boolean {
  const text = message.toLocaleLowerCase("tr-TR");
  return (
    text.includes("baştan") ||
    text.includes("bastan") ||
    text.includes("başka ürün") ||
    text.includes("baska urun") ||
    text.includes("sıfırla") ||
    text.includes("sifirla")
  );
}

/** Sohbeti ürün seçimine döndürür. */
export function resetState(state: ConversationState): ConversationState {
  return {
    id: state.id,
    productCategory: null,
    plan: null,
    budgetMin: null,
    budgetMax: null,
    preferences: {},
  };
}

/**
 * Tavsiye verildikten sonraki iyileştirme isteklerini uygular
 * ("daha ucuzları göster", "bütçemi artırayım").
 *
 * @returns Durum değiştiyse yeni durum, aksi halde null.
 */
export function applyRefinement(
  state: ConversationState,
  message: string,
): ConversationState | null {
  const text = message.toLocaleLowerCase("tr-TR");

  if (/daha ucuz|daha uygun|ucuzlar/.test(text)) {
    return {
      ...state,
      preferences: { ...state.preferences, priority: "budget" },
    };
  }

  if (/bütçemi artır|butcemi artir|bütçeyi artır|butceyi artir/.test(text)) {
    const preferences = { ...state.preferences };
    delete preferences[BUDGET_QUESTION.id];

    return { ...state, budgetMin: null, budgetMax: null, preferences };
  }

  return null;
}
