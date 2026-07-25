import type { CategoryPlan } from "@/lib/chat/plan";

/**
 * ---------------------------------------------------------------------------
 * Arama sorgusu üretimi
 * ---------------------------------------------------------------------------
 * Kullanıcının tercihlerini pazaryerinin arama kutusuna yazılacak Türkçe bir
 * ifadeye çevirir.
 *
 * Bu, filtrelemenin BİRİNCİ katmanıdır: pazaryeri kendi arama motoruyla eleme
 * yapar. Başlıktan çıkarılan etiketler yalnızca ikinci, gevşek bir katmandır —
 * çünkü ürün başlığı her özelliği yazmaz.
 * ---------------------------------------------------------------------------
 */

/**
 * Küratörlü kategorilerin tercih değerleri için elle seçilmiş arama terimleri.
 *
 * LLM üretimi planlarda bu tablo boş kalır; o durumda seçeneğin Türkçe
 * etiketi kullanılır (bkz. `modifierFor`).
 */
const PREFERENCE_TERMS: Record<string, string> = {
  gaming: "oyuncu",
  wireless: "kablosuz",
  wired: "kablolu",
  office: "ofis",
  inear: "kulak içi",
  overear: "kulak üstü",
  music: "bluetooth",
  mopping: "paspaslı",
  light: "ince",
};

/**
 * "Farketmez" anlamına gelen cevaplar — sorguya eklenmemeli, aramayı
 * gereksiz daraltırlar.
 */
const NEUTRAL_VALUES = new Set(["any", "farketmez", "hepsi", "either", "both"]);
const NEUTRAL_LABEL = /farketmez|fark etmez|önemli değil|hepsi|bilmiyorum/i;

/**
 * Bir cevabı arama terimine çevirir.
 *
 * Öncelik sırası:
 *   1. Elle seçilmiş terim (küratörlü kategoriler)
 *   2. Seçeneğin Türkçe etiketi (LLM üretimi planlar)
 *   3. Hiçbiri uygun değilse atla
 */
function modifierFor(plan: CategoryPlan, questionId: string, value: string): string | null {
  if (!value || NEUTRAL_VALUES.has(value)) return null;

  const curated = PREFERENCE_TERMS[value];
  if (curated) return curated;

  const question = plan.questions.find((q) => q.id === questionId);
  const option = question?.options.find((o) => o.value === value);
  if (!option) return null;

  const label = option.label.toLocaleLowerCase("tr-TR").trim();
  if (NEUTRAL_LABEL.test(label)) return null;

  // Uzun etiketler arama sorgusunu bozar ("çok önemli, hafif olsun").
  // En fazla iki kelimelik, sıfat gibi duran etiketleri kabul et.
  const words = label.split(/\s+/);
  if (words.length > 2) return null;

  return label;
}

/**
 * Plan ve cevaplardan arama ifadesi kurar.
 *
 * @example buildSearchQuery(mousePlan, { usage: "gaming", connection: "wireless" })
 *          -> "kablosuz oyuncu mouse"
 */
export function buildSearchQuery(
  plan: CategoryPlan,
  answers: Record<string, string>,
): string {
  const modifiers: string[] = [];

  for (const [questionId, value] of Object.entries(answers)) {
    const term = modifierFor(plan, questionId, value);
    // Aynı terim iki tercihten de gelebilir.
    if (term && !modifiers.includes(term)) modifiers.push(term);
  }

  // Türkçe'de niteleyiciler isimden önce gelir: "kablosuz oyuncu mouse".
  return [...modifiers, plan.searchTerm].join(" ").trim();
}

/** Önbellek anahtarı — aynı sorgu tekrar geldiğinde scraping yapılmaz. */
export function cacheKey(categoryKey: string, searchQuery: string): string {
  return `${categoryKey}::${searchQuery.toLocaleLowerCase("tr-TR")}`;
}
