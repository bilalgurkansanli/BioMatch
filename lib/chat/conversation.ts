import {
  findCategory,
  type CategoryQuestion,
  CATEGORIES,
} from "@/lib/products/catalog";
import { formatPrice } from "@/lib/utils";
import type { ConversationStage, RecommendedProduct } from "@/types/chat";

import type { Understanding } from "./understand";

/**
 * ---------------------------------------------------------------------------
 * Sohbet durum makinesi
 * ---------------------------------------------------------------------------
 * Akış tek bir kurala indirgenmiştir: "eksik olan ilk bilgiyi sor."
 *
 *   kategori yok            -> PRODUCT_TYPE   (ne arıyorsun?)
 *   kategori sorusu eksik   -> PRIORITIES     (oyun mu ofis mi? kablosuz mu?)
 *   öncelik eksik           -> PRIORITIES     (bütçe mi performans mı?)
 *   bütçe eksik             -> PRIORITIES     (ne kadar ayırıyorsun?)
 *   hepsi tamam             -> RECOMMENDATION (ürünleri getir, skorla, öner)
 *
 * Bu sayede aşama, durumun kendisinden TÜRETİLİR; ayrıca saklanan bir aşama
 * değişkeninin gerçekle tutarsız kalma riski yoktur.
 *
 * Asistanın metinleri bilinçli olarak şablondur, LLM üretimi değildir:
 * sorular deterministik, hızlı ve test edilebilir olmalı. LLM yalnızca
 * kullanıcıyı ANLAMAK için kullanılır (bkz. lib/chat/understand.ts).
 * ---------------------------------------------------------------------------
 */

/** Sohbetin kalıcı hâli — `ChatSession` satırının uygulama içi karşılığı. */
export interface ConversationState {
  id: string;
  productCategory: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  /** Kategori sorularının cevapları + "priority" ve "budget" anahtarları. */
  preferences: Record<string, string>;
}

/** Her kategoride sorulan ortak öncelik sorusu. */
const PRIORITY_QUESTION: CategoryQuestion = {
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
const BUDGET_QUESTION: CategoryQuestion = {
  id: "budget",
  prompt: "Bütçen ne kadar? Rakam yazabilirsin (örn. 2500 TL).",
  options: [{ label: "Bütçem esnek, farketmez", value: "any" }],
};

/** Kategori sorulurken sunulan hızlı yanıtlar. */
const CATEGORY_QUICK_REPLIES = CATEGORIES.map(
  (category) => `${category.label} arıyorum`,
);

// ---------------------------------------------------------------------------
// Durum sorguları
// ---------------------------------------------------------------------------

/**
 * Cevaplanmayı bekleyen ilk soruyu döndürür; hepsi cevaplandıysa null.
 * Sıra: kategoriye özel sorular -> öncelik -> bütçe.
 */
export function pendingQuestion(
  state: ConversationState,
): CategoryQuestion | null {
  if (!state.productCategory) return null;

  const category = findCategory(state.productCategory);
  if (!category) return null;

  for (const question of category.questions) {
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
 * `preferences` içinden YALNIZCA ürün etiketleriyle eşleşebilecek anahtarları
 * süzer.
 *
 * Bu bag aynı zamanda "priority" ve "budget" gibi akış kontrol değerlerini de
 * taşır; bunlar hiçbir ürünün etiketi değildir. Filtreye olduğu gibi
 * verildiğinde tüm ürünleri elerlerdi.
 */
export function productFilters(
  state: ConversationState,
): Record<string, string> {
  if (!state.productCategory) return {};

  const category = findCategory(state.productCategory);
  if (!category) return {};

  const filters: Record<string, string> = {};
  for (const question of category.questions) {
    const answer = state.preferences[question.id];
    if (answer) filters[question.id] = answer;
  }

  return filters;
}

/** Aşamayı durumdan türetir. */
export function stageFor(state: ConversationState): ConversationStage {
  if (!state.productCategory) return "PRODUCT_TYPE";
  return pendingQuestion(state) ? "PRIORITIES" : "RECOMMENDATION";
}

// ---------------------------------------------------------------------------
// Durum geçişi
// ---------------------------------------------------------------------------

/**
 * Çıkarım sonucunu duruma uygular ve YENİ bir durum nesnesi döndürür.
 *
 * @param asked Bu mesaj gönderilmeden önce kullanıcıya sorulmuş olan soru.
 */
export function applyUnderstanding(
  state: ConversationState,
  understanding: Understanding,
  asked: CategoryQuestion | null,
): ConversationState {
  const preferences = { ...state.preferences };

  // Bekleyen sorunun cevabı geldiyse kaydet.
  if (asked && understanding.answer) {
    preferences[asked.id] = understanding.answer;
  }

  // Kullanıcı bütçe sınırı olmadığını söylediyse bütçe sorusunu kapat.
  if (understanding.budgetIrrelevant) {
    preferences[BUDGET_QUESTION.id] = "any";
  }

  /**
   * Kategori değişirse (kullanıcı "aslında kulaklık bakıyorum" derse) o
   * kategoriye ait cevaplar geçersizdir — yalnızca kategoriden bağımsız
   * alanlar (öncelik, bütçe) taşınır.
   */
  const nextCategory = understanding.category ?? state.productCategory;
  const categoryChanged =
    nextCategory !== null && nextCategory !== state.productCategory;

  const carriedPreferences = categoryChanged
    ? Object.fromEntries(
        Object.entries(preferences).filter(([key]) =>
          [PRIORITY_QUESTION.id, BUDGET_QUESTION.id].includes(key),
        ),
      )
    : preferences;

  return {
    id: state.id,
    productCategory: nextCategory,
    budgetMin: understanding.budgetMin ?? state.budgetMin,
    budgetMax: understanding.budgetMax ?? state.budgetMax,
    preferences: carriedPreferences,
  };
}

// ---------------------------------------------------------------------------
// Asistan metinleri
// ---------------------------------------------------------------------------

/**
 * Kategori sorulduğunda gösterilen mesaj.
 *
 * @param failedToUnderstand Kullanıcı bir şey yazdı ama kategori çözülemediyse
 *   true. Sohbet sıfırlandığında false olmalı — orada anlaşılmayan bir şey yok.
 */
export function categoryPrompt(failedToUnderstand: boolean): {
  content: string;
  quickReplies: string[];
} {
  return {
    content: failedToUnderstand
      ? "Ne aradığını tam çözemedim. Şu an şu kategorilerde yardımcı olabiliyorum:"
      : "Tabii, baştan başlayalım. Hangi ürünü arıyorsun?",
    quickReplies: CATEGORY_QUICK_REPLIES,
  };
}

/** Bekleyen soruyu mesaja çevirir. */
export function questionMessage(
  state: ConversationState,
  question: CategoryQuestion,
): { content: string; quickReplies: string[] } {
  const category = state.productCategory
    ? findCategory(state.productCategory)
    : undefined;

  // İlk soruyu sorarken kategoriyi teyit et; kullanıcı yanlış anlaşılmayı
  // hemen fark etsin.
  const isFirstQuestion =
    category !== undefined &&
    category.questions.length > 0 &&
    question.id === category.questions[0].id;

  const prefix =
    isFirstQuestion && category
      ? `Harika, ${category.label} bakıyoruz. `
      : "";

  return {
    content: `${prefix}${question.prompt}`,
    quickReplies: question.options.map((option) => option.label),
  };
}

/** Bütçe özetini insan diline çevirir ("1.000,00 ₺ – 2.000,00 ₺ arası"). */
function describeBudget(state: ConversationState): string | null {
  const { budgetMin, budgetMax } = state;

  if (budgetMin !== null && budgetMax !== null) {
    return `${formatPrice(budgetMin)} – ${formatPrice(budgetMax)} arası`;
  }
  if (budgetMax !== null) return `${formatPrice(budgetMax)} altı`;
  if (budgetMin !== null) return `${formatPrice(budgetMin)} üstü`;
  return null;
}

/**
 * Tavsiye mesajını kurar.
 *
 * @param relaxed Filtrenin gevşetilip gevşetilmediği (bkz. `fetchProducts`).
 */
export function recommendationMessage(
  state: ConversationState,
  recommendations: RecommendedProduct[],
  relaxed: "none" | "preferences" | "budget",
): { content: string; quickReplies: string[] } {
  const category = state.productCategory
    ? findCategory(state.productCategory)
    : undefined;
  const label = category?.label ?? "ürün";

  if (recommendations.length === 0) {
    return {
      content:
        `Bu kriterlere uyan ${label} bulamadım. Bütçeyi biraz esnetmeyi veya ` +
        `tercihleri değiştirmeyi dener misin?`,
      quickReplies: ["Bütçemi artırayım", "Baştan başlayalım"],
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
   * `fetchProducts` üst bütçeye küçük bir tolerans tanır (bkz. BUDGET_TOLERANCE).
   * Bundan yararlanan bir ürün listeye girdiyse bunu söylemek zorundayız —
   * aksi halde kullanıcı "3.000 TL altı" isteyip 3.149 TL'lik ürün görür.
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

/** Sohbeti kategori seçimine döndürür; öncelik ve bütçe de temizlenir. */
export function resetState(state: ConversationState): ConversationState {
  return {
    id: state.id,
    productCategory: null,
    budgetMin: null,
    budgetMax: null,
    preferences: {},
  };
}

/**
 * Tavsiye verildikten sonraki iyileştirme isteklerini uygular
 * ("daha ucuzları göster", "bütçemi artırayım").
 *
 * Bu istekler bekleyen bir soruya cevap olmadığı için `understand()` tarafından
 * yakalanmaz; burada ayrıca ele alınır.
 *
 * @returns Durum değiştiyse yeni durum, aksi halde null.
 */
export function applyRefinement(
  state: ConversationState,
  message: string,
): ConversationState | null {
  const text = message.toLocaleLowerCase("tr-TR");

  // "Daha ucuz" -> ağırlığı fiyata kaydır.
  if (/daha ucuz|daha uygun|ucuzlar/.test(text)) {
    return {
      ...state,
      preferences: { ...state.preferences, priority: "budget" },
    };
  }

  // "Bütçemi artırayım" -> bütçeyi sıfırla, soru yeniden sorulsun.
  if (/bütçemi artır|butcemi artir|bütçeyi artır|butceyi artir/.test(text)) {
    const preferences = { ...state.preferences };
    delete preferences[BUDGET_QUESTION.id];

    return { ...state, budgetMin: null, budgetMax: null, preferences };
  }

  return null;
}
