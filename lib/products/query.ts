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
 *   - Başlık hiçbir seçenekten söz etmiyorsa ürün ELENMEZ — "bilinmiyor" ile
 *     "uyuşmuyor" ayrımı, `matchesPreferences` ile aynı ilke.
 *   - Tek kelimelik etiketler yalnızca AYIRT EDİCİYSE kullanılır (aşağıya bkz).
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

    /**
     * Eleme ETİKETE değil, `titleTerms`e bakar — varsa.
     *
     * Ölçülmüş hata: mekanik klavye switch sorusunda etiketler "Doğrusal /
     * Taktil / Sesli" üretildi, ürün başlıkları ise "Red Switch" / "Blue
     * Switch" yazıyordu. İki küme hiç kesişmediği için eleme sessizce hiçbir
     * şey yapmadı ve "sesli (blue)" diyen kullanıcıya red switch klavye
     * gösterildi (2026-07-29).
     *
     * Alan yoksa etikete düşülür: bu alan eklenmeden önce üretilip önbelleğe
     * yazılmış planlar var ve onları bozmak, çalışan elemeyi de kaybetmek
     * olurdu.
     */
    const chosenPhrases = matchPhrases(chosenOption);
    if (chosenPhrases.length === 0) continue;

    /**
     * Başlık seçilenlerden HERHANGİ birini söylüyorsa karar veremeyiz.
     * "Blue Switch Kırmızı Gövde" gibi başlıklarda iki terim birden geçebiliyor;
     * böyle bir başlıkta eleme yapmak kumar olurdu.
     *
     * KELİME SINIRINDA aranıyor, düz `includes` ile değil. Aksi hâlde
     * "Redragon" markası "red" terimini içerdiği için, kırmızı switch seçen
     * kullanıcıda mavi switch'li Redragon klavyeler elenemiyordu — marka adı
     * elemeyi susturuyordu (test yakaladı).
     */
    if (chosenPhrases.some((phrase) => phraseInTitle(normalized, phrase))) {
      continue;
    }

    const chosenWords = new Set(
      chosenPhrases.flatMap((phrase) => phrase.split(" ")).filter(Boolean),
    );

    for (const other of question.options) {
      if (other.value === chosen) continue;

      const otherIsExplicit = hasExplicitTerms(other);

      for (const phrase of matchPhrases(other)) {
        if (NEUTRAL_LABEL.test(phrase)) continue;

        if (phrase.includes(" ")) {
          if (normalized.includes(phrase)) return true;
          continue;
        }

        /**
         * TEK KELİMELİK ölçüt — eskiden tamamen atlanıyordu ve bu koca bir
         * açıktı: klavye seçenekleri parantez atıldıktan sonra "mekanik",
         * "membran", "ofis", "oyuncu" gibi tek kelimeye iniyor. Yani "ofis
         * klavyesi" diyen kullanıcıya oyuncu klavyesi göstermeyi engelleyen
         * HİÇBİR başlık kontrolü yoktu.
         *
         * Yine de her tek kelime kullanılamaz; iki şart aranıyor:
         *
         *   1. AYIRT EDİCİ olmalı — kelime, bu sorunun yalnızca TEK bir
         *      seçeneğinde geçmeli. "Kablolu" ile "Kablolu/Kablosuz" gibi
         *      seçeneklerde ortak kelime, hangi seçeneğin kastedildiğini
         *      söylemez ve yanlış eleme yapar.
         *   2. Yeterince uzun olmalı — kısa kelimeler ("pro", "usb") alakasız
         *      başlıklarda tesadüfen geçiyor.
         *
         * Kelime SINIRINDA aranıyor: "ofis" araması "profesyonel" içinde
         * eşleşmemeli.
         */
        /**
         * Uzunluk eşiği YALNIZCA etikete düşüldüğünde uygulanır.
         *
         * `titleTerms` planın yazarı tarafından "bu kelime başlıkta geçer"
         * diye BİLEREK verilmiş bir beyan; etiket ise tahmin. Beyanı üç harf
         * diye elemek, "red" gibi gerçek ve ayırt edici bir terimi kaybetmek
         * demekti — canlıda red switch klavye tam bu yüzden elenemedi.
         */
        if (!otherIsExplicit && phrase.length < MIN_DISTINCTIVE_LENGTH) continue;
        if (chosenWords.has(phrase)) continue;
        if (!isDistinctive(phrase, question, other.value)) continue;

        /**
         * Ünsüz yumuşaması: "mekanik" başlıkta "mekaniği" olarak geçebiliyor
         * (k→ğ). Tam kelime aranırsa bu hâller kaçar — aynı tuzağa kategori
         * süzgeci de düşmüştü (bkz. scrapers/parse.ts, `softStem`).
         */
        if (wordBoundaryIncludes(normalized, softStem(phrase))) return true;
      }
    }
  }

  return false;
}

/**
 * Bir seçeneğin başlıkta ARANACAK ifadeleri.
 *
 * `titleTerms` varsa o kullanılır; yoksa etikete düşülür. Etiket son çare
 * çünkü iki işi birden görmek zorunda kalıyor — hem kullanıcıya okunur olmak
 * hem başlıkta geçmek — ve bu ikisi çoğu zaman çelişiyor.
 */
export function matchPhrases(option: PlanOption): string[] {
  if (hasExplicitTerms(option)) {
    return option
      .titleTerms!.map((term) => optionPhrase(term))
      .filter((term) => term.length > 0);
  }

  const fallback = optionPhrase(option.label);
  return fallback ? [fallback] : [];
}

type PlanOption = CategoryPlan["questions"][number]["options"][number];

/** Seçenek başlık terimlerini AÇIKÇA bildirmiş mi, yoksa etikete mi düşülüyor? */
function hasExplicitTerms(option: PlanOption): boolean {
  return Array.isArray(option.titleTerms) && option.titleTerms.length > 0;
}

/**
 * İfade başlıkta KELİME olarak geçiyor mu?
 *
 * Çok kelimeli ifadelerde düz kapsama yeterli (boşluk zaten sınır sayılıyor);
 * tek kelimede sınır kontrolü şart, yoksa marka adları elemeyi susturuyor.
 */
function phraseInTitle(title: string, phrase: string): boolean {
  return phrase.includes(" ")
    ? title.includes(phrase)
    : wordBoundaryIncludes(title, phrase);
}

/**
 * Tek kelimelik bir eleme ölçütü için en az uzunluk.
 *
 * 5 harf: "ofis" (4) gibi kısa ama ayırt edici kelimeleri kaybetmemek için
 * düşük tutulmadı — tam tersi, "ofis" gibi kelimeler ürün adında marka/seri
 * parçası olarak da geçebiliyor. Ayırt edicilik şartı zaten asıl korumayı
 * sağlıyor; uzunluk ikinci bir emniyet.
 */
const MIN_DISTINCTIVE_LENGTH = 4;

/**
 * Eşleşen kelimenin sonuna eklenebilecek en fazla harf.
 *
 * Türkçe çekim eki ("-si", "-ği", "-ler") bu uzunluğa sığıyor; başka bir
 * kelimeye dönüşme ("red" -> "redragon") sığmıyor.
 */
const MAX_INFLECTION_SUFFIX = 3;

/** Yumuşayan son ünsüzü atar: "mekanik" -> "mekani", "kitap" -> "kita". */
const MUTATING_FINALS = "kptç";

function softStem(word: string): string {
  if (word.length < MIN_DISTINCTIVE_LENGTH) return word;
  return MUTATING_FINALS.includes(word.slice(-1)) ? word.slice(0, -1) : word;
}

/** Kelime, bu sorunun yalnızca tek bir seçeneğinde mi geçiyor? */
function isDistinctive(
  word: string,
  question: CategoryPlan["questions"][number],
  ownerValue: string,
): boolean {
  for (const option of question.options) {
    if (option.value === ownerValue) continue;

    /**
     * Ayırt edicilik de `titleTerms` üzerinden ölçülür — eleme hangi kümeye
     * bakıyorsa çakışma da orada aranmalı. Etikete bakılsaydı, terimleri
     * çakışan iki seçenek ayırt edici sanılırdı.
     */
    const words = matchPhrases(option).flatMap((phrase) => phrase.split(" "));
    if (words.includes(word)) return false;
  }

  return true;
}

/** `includes` değil KELİME eşleşmesi: "ofis" ~ "profesyonel" içinde geçmesin. */
export function wordBoundaryIncludes(haystack: string, word: string): boolean {
  let from = 0;

  for (;;) {
    const index = haystack.indexOf(word, from);
    if (index === -1) return false;

    const before = index === 0 ? " " : haystack[index - 1];

    if (!/[a-zçğıöşü0-9]/i.test(before)) {
      /**
       * BAŞ sınırı tuttu. Sonda ise EK KADAR uzamaya izin var, kelimenin
       * tamamen başkasına dönüşmesine değil.
       *
       * Neden serbest bırakılmıyor: Türkçe ekler kelimeyi uzatıyor ("oyuncu"
       * -> "oyuncusu", "mekanik" -> "mekaniği") ve bunları kaçırmamak
       * gerekiyor. Ama sınırsız bırakıldığında "red" terimi "Redragon" marka
       * adıyla eşleşiyordu; sonuç, kırmızı switch seçen kullanıcıda mavi
       * switch'li Redragon klavyelerin elenememesiydi — marka adı elemeyi
       * susturuyordu (test yakaladı).
       *
       * Üç harf, Türkçe çekim eklerinin pratikte yettiği uzunluk;
       * "ragon" (5) buna sığmıyor.
       */
      const rest = haystack.slice(index + word.length);
      const suffix = /^[a-zçğıöşü]*/i.exec(rest)?.[0] ?? "";

      if (suffix.length <= MAX_INFLECTION_SUFFIX) return true;
    }

    from = index + 1;
  }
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
