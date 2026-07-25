import { findCategory } from "./catalog";

/**
 * ---------------------------------------------------------------------------
 * Arama sorgusu üretimi
 * ---------------------------------------------------------------------------
 * Kullanıcının tercihlerini pazaryerinin arama kutusuna yazılacak Türkçe bir
 * ifadeye çevirir.
 *
 * Bu, filtrelemenin BİRİNCİ katmanıdır: pazaryeri kendi arama motoruyla
 * eleme yapar. Başlıktan çıkarılan etiketler (bkz. parse.ts) yalnızca ikinci,
 * gevşek bir katman olarak kullanılır — çünkü başlık her özelliği yazmaz.
 * ---------------------------------------------------------------------------
 */

/**
 * Tercih değerinden arama terimine eşleme.
 *
 * Yalnızca AYIRT EDİCİ terimler var. "creative" veya "power" gibi soyut
 * tercihler sorguya eklenmez: "güçlü laptop" araması sonuçları daraltmaz,
 * sadece alakasız hale getirir.
 */
const PREFERENCE_TERMS: Record<string, string> = {
  // mouse
  gaming: "oyuncu",
  wireless: "kablosuz",
  wired: "kablolu",
  office: "ofis",

  // kulaklık
  inear: "kulak içi",
  overear: "kulak üstü",
  music: "bluetooth",

  // robot süpürge
  mopping: "paspaslı",

  // laptop
  light: "ince",
};

/**
 * Kategori ve tercihlerden arama ifadesi kurar.
 *
 * @example buildSearchQuery("mouse", { usage: "gaming", connection: "wireless" })
 *          -> "kablosuz oyuncu mouse"
 */
export function buildSearchQuery(
  category: string,
  preferences: Record<string, string>,
): string {
  const definition = findCategory(category);
  const base = definition?.label ?? category;

  const modifiers: string[] = [];
  for (const value of Object.values(preferences)) {
    const term = PREFERENCE_TERMS[value];
    // Aynı terim iki tercihten de gelebilir ("office" hem usage hem başka yerde).
    if (term && !modifiers.includes(term)) modifiers.push(term);
  }

  // Türkçe'de niteleyiciler isimden önce gelir: "kablosuz oyuncu mouse".
  return [...modifiers, base].join(" ");
}

/** Önbellek anahtarı — aynı sorgu tekrar geldiğinde scraping yapılmaz. */
export function cacheKey(category: string, searchQuery: string): string {
  return `${category}::${searchQuery.toLocaleLowerCase("tr-TR")}`;
}
