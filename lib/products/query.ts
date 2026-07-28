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

/** Cevapları arama niteleyicilerine çevirir. */
function modifiersFor(
  plan: CategoryPlan,
  answers: Record<string, string>,
): string[] {
  const modifiers: string[] = [];

  for (const [questionId, value] of Object.entries(answers)) {
    const term = modifierFor(plan, questionId, value);
    // Aynı terim iki tercihten de gelebilir.
    if (term && !modifiers.includes(term)) modifiers.push(term);
  }

  return modifiers;
}

/**
 * Plan ve cevaplardan arama ifadesi kurar.
 *
 * @param plain Tercihleri sorguya EKLEME, yalnızca kategori terimini kullan.
 *              Fiyat karşılaştırma kaynakları için gerekli — bkz.
 *              `MarketplaceScraper.queryStyle` (scrapers/types.ts).
 *
 * @example buildSearchQuery(mousePlan, { usage: "gaming", connection: "wireless" })
 *          -> "kablosuz oyuncu mouse"
 * @example buildSearchQuery(mousePlan, { ... }, true)
 *          -> "mouse"
 */
export function buildSearchQuery(
  plan: CategoryPlan,
  answers: Record<string, string>,
  plain = false,
): string {
  if (plain) return plan.searchTerm.trim();

  // Türkçe'de niteleyiciler isimden önce gelir: "kablosuz oyuncu mouse".
  return [...modifiersFor(plan, answers), plan.searchTerm].join(" ").trim();
}

/**
 * Parantez içi açıklamayı atar: "Kulak üstü (daha konforlu)" -> "kulak üstü"
 */
function optionPhrase(label: string): string {
  return label
    .replaceAll(/\(.*?\)/g, " ")
    .toLocaleLowerCase("tr-TR")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/**
 * Ürün başlığı, kullanıcının seçmediği bir seçeneği AÇIKÇA söylüyor mu?
 *
 * NEDEN GEREKLİ: tercih filtresi (`matchesPreferences` — fetch.ts) etiketlere
 * dayanıyor, etiketler de `TAG_RULES` sözlüğünden geliyor. O sözlükte yalnızca
 * elle yazılmış dört kategori var. Kullanıcı "kablosuz kulaklık" yazdığında
 * kategori LLM üretimi oluyor, `inferTags` boş dönüyor ve filtre HİÇBİR ŞEYİ
 * elemiyor. Sonuç: kullanıcıya "kulak üstü mü, kulak içi mi?" diye soruluyor,
 * "kulak üstü" cevabı alınıyor ve listede kulak içi ürünler gösteriliyor
 * (gözlemlendi 2026-07-28). Kullanıcıya filtre yaptırıp filtreyi yok saymak,
 * hiç sormamaktan kötü.
 *
 * Bu kontrol sözlüğe İHTİYAÇ DUYMAZ: planın kendi seçenek etiketlerini
 * kullanır, dolayısıyla LLM'in ürettiği her kategoride çalışır.
 *
 * Kasıtlı olarak ihtiyatlı:
 *   - Başlık seçilen seçeneği de söylüyorsa çelişki sayılmaz (belirsiz).
 *   - Yalnızca ÇOK KELİMELİ etiketler aranır; "Oyun" gibi tek kelimeler
 *     alakasız başlıklarda tesadüfen geçer.
 *   - Başlık hiçbir seçenekten söz etmiyorsa ürün ELENMEZ — "bilinmiyor" ile
 *     "uyuşmuyor" ayrımı, `matchesPreferences` ile aynı ilke.
 */
export function contradictsAnswers(
  title: string,
  plan: CategoryPlan,
  answers: Record<string, string>,
): boolean {
  const normalized = title.toLocaleLowerCase("tr-TR");

  for (const question of plan.questions) {
    const chosen = answers[question.id];
    if (!chosen || NEUTRAL_VALUES.has(chosen)) continue;

    const chosenOption = question.options.find(
      (option) => option.value === chosen,
    );
    if (!chosenOption) continue;

    const chosenPhrase = optionPhrase(chosenOption.label);
    if (!chosenPhrase || NEUTRAL_LABEL.test(chosenPhrase)) continue;

    // Başlık zaten seçileni söylüyorsa karar veremeyiz; elemeyiz.
    if (normalized.includes(chosenPhrase)) continue;

    for (const other of question.options) {
      if (other.value === chosen) continue;

      const phrase = optionPhrase(other.label);
      if (!phrase || NEUTRAL_LABEL.test(phrase)) continue;
      if (!phrase.includes(" ")) continue;

      if (normalized.includes(phrase)) return true;
    }
  }

  return false;
}

/**
 * Önbellek anahtarı — aynı sorgunun aynı sayfası tekrar geldiğinde scraping
 * yapılmaz.
 *
 * Sayfa anahtara DAHİL: sayfa 2 ile sayfa 1 farklı ürün kümeleridir, aynı
 * anahtarı paylaşsalardı derinleştirme ilk sayfayı okuyup dururdu.
 */
export function cacheKey(
  categoryKey: string,
  searchQuery: string,
  page: number,
): string {
  const base = `${categoryKey}::${searchQuery.toLocaleLowerCase("tr-TR")}`;
  return page > 1 ? `${base}::s${page}` : base;
}
