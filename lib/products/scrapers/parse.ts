/**
 * ---------------------------------------------------------------------------
 * Ayrıştırma ve normalleştirme yardımcıları
 * ---------------------------------------------------------------------------
 * Pazaryerleri veriyi Türkçe biçimde ve serbest metin içinde verir:
 * "1.234,56 TL", "5 yıldız üzerinden 4,4", "18.564 derecelendirme".
 * Bu dosya onları sayıya çevirir ve başlıktan marka/etiket çıkarır.
 * ---------------------------------------------------------------------------
 */

import { findCategory } from "../catalog";

/**
 * Türkçe biçimli fiyatı sayıya çevirir.
 * Nokta binlik, virgül ondalık ayırıcıdır: "1.234,56 TL" -> 1234.56
 */
export function parsePrice(raw: string | undefined | null): number | null {
  if (!raw) return null;

  const match = raw.match(/(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/);
  if (!match) return null;

  const whole = match[1].replaceAll(".", "");
  const fraction = match[2] ?? "0";
  const value = Number.parseFloat(`${whole}.${fraction.padEnd(2, "0")}`);

  // Kupon/kampanya metinlerinden gelen saçma değerleri ele.
  return Number.isFinite(value) && value > 0 && value < 10_000_000
    ? value
    : null;
}

/**
 * Puanı çıkarır. İki biçim de desteklenir:
 *   Amazon        -> "5 yıldız üzerinden 4,4"
 *   Hepsiburada   -> "Ürün puanı 4.6, 517 değerlendirme"
 */
export function parseRating(raw: string | undefined | null): number | null {
  if (!raw) return null;

  // "üzerinden 4,4" kalıbı varsa oradaki sayıyı al; yoksa ilk ondalıklı sayıyı.
  const scoped = raw.match(/üzerinden\s*(\d(?:[.,]\d)?)/i);
  const generic = raw.match(/(\d(?:[.,]\d)?)/);
  const source = scoped?.[1] ?? generic?.[1];
  if (!source) return null;

  const value = Number.parseFloat(source.replace(",", "."));
  return Number.isFinite(value) && value >= 0 && value <= 5 ? value : null;
}

/** "18.564 derecelendirme" / "(10023)" -> 18564 / 10023 */
export function parseCount(raw: string | undefined | null): number {
  if (!raw) return 0;

  const match = raw.match(/(\d{1,3}(?:\.\d{3})+|\d+)/);
  if (!match) return 0;

  const value = Number.parseInt(match[1].replaceAll(".", ""), 10);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

// ---------------------------------------------------------------------------
// Marka
// ---------------------------------------------------------------------------

/**
 * Bilinen markalar. Başlıklar "Logitech M330 ..." gibi markayla başlar ama
 * her zaman değil ("Yeni Nesil Kablosuz Mouse Logitech ..."), bu yüzden önce
 * listede aranır, bulunamazsa ilk kelimeye düşülür.
 */
const KNOWN_BRANDS = [
  "Logitech", "Razer", "HyperX", "SteelSeries", "Corsair", "Glorious",
  "Asus", "MSI", "Acer", "Lenovo", "Dell", "HP", "Monster", "Casper",
  "Apple", "Samsung", "Xiaomi", "Redmi", "Sony", "Bose", "JBL", "Philips",
  "Jabra", "Anker", "Soundcore", "Sennheiser", "Marshall", "Beats",
  "Roborock", "Ecovacs", "Dreame", "iRobot", "Fakir", "Arzum", "Tefal", "Ezviz",
  "Trust", "Rampage", "MF Product", "Inca", "Everest", "Havit", "Redragon",
  "Microsoft", "Huawei", "Honor", "TCL", "Realme", "Oppo", "Lg",
];
// NOT: "Gaming" ve "Dark" bilinçli olarak listede DEĞİL. Bunlar başlıklarda
// sıfat olarak geçiyor ("... Rgb Wireless Gaming Mouse") ve marka sanılıyordu.

/**
 * Alt marka -> ana marka eşlemesi.
 *
 * Aynı ürün bir pazaryerinde "Redmi Buds 6", diğerinde "Xiaomi Redmi Buds 6"
 * olarak listeleniyor. Alt markayı ana markaya indirgemezsek tekilleştirme
 * bunları iki ayrı ürün sayar ve kullanıcıya aynı kulaklığı iki kez gösteririz.
 */
const BRAND_ALIASES: Record<string, string> = {
  redmi: "Xiaomi",
  poco: "Xiaomi",
  galaxy: "Samsung",
  soundcore: "Anker",
  rog: "Asus",
  tuf: "Asus",
  predator: "Acer",
  nitro: "Acer",
  thinkpad: "Lenovo",
  ideapad: "Lenovo",
};

/**
 * Marka `KNOWN_BRANDS` listesinden mi geldi, yoksa başlığın ilk kelimesinden
 * mi TAHMİN edildi?
 *
 * Tekilleştirme bu ayrımı kullanır: tahmin edilen marka güvenilmezdir.
 * Satıcı adıyla başlayan başlıklarda ilk kelime markayı değil satıcıyı verir
 * ve aynı ürün ayrı ürünlere bölünür:
 *
 *   "The One Junior Buğu Önleyici Yüzme Gözlüğü"        -> marka "The"
 *   "Misda Store The One Junior Buğu Önleyici Yüzme..."  -> marka "Misda"
 *   "CetKing The One Junior Buğu Önleyici Yüzme..."      -> marka "CetKing"
 *
 * Üçü de aynı gözlük; üç ayrı ürün olarak listeleniyordu.
 */
export function isKnownBrand(brand: string | null): boolean {
  if (!brand) return false;

  const needle = brand.toLocaleLowerCase("tr-TR");
  return KNOWN_BRANDS.some(
    (known) => known.toLocaleLowerCase("tr-TR") === needle,
  );
}

/** Başlıktan markayı çıkarır ve alt markaları ana markaya indirger. */
export function extractBrand(title: string): string | null {
  const normalized = title.toLocaleLowerCase("tr-TR");

  for (const brand of KNOWN_BRANDS) {
    const needle = brand.toLocaleLowerCase("tr-TR");
    // Kelime sınırı: "Lg" markası "Bilgisayar" içinde eşleşmesin.
    if (new RegExp(`(^|[^a-z0-9ğüşıöç])${needle}([^a-z0-9ğüşıöç]|$)`, "i").test(normalized)) {
      return BRAND_ALIASES[needle] ?? brand;
    }
  }

  const firstWord = title.trim().split(/\s+/)[0];
  if (!firstWord || firstWord.length < 2) return null;

  return BRAND_ALIASES[firstWord.toLocaleLowerCase("tr-TR")] ?? firstWord;
}

// ---------------------------------------------------------------------------
// Etiket çıkarımı
// ---------------------------------------------------------------------------

/**
 * Başlıktan etiket çıkarma kuralları. Anahtarlar `CATEGORIES` içindeki soru
 * seçenek değerleriyle birebir aynıdır — böylece filtreleme aynı sözlüğü kullanır.
 *
 * `fallback` alanı: hiçbir kural eşleşmezse o boyut için varsayılan etiket.
 * Örn. bir mouse başlığında "kablosuz" geçmiyorsa büyük olasılıkla kabloludur.
 */
interface TagRule {
  tag: string;
  pattern: RegExp;
}

const TAG_RULES: Record<string, TagRule[]> = {
  mouse: [
    { tag: "wireless", pattern: /kablosuz|wireless|bluetooth|2\.4\s?g/i },
    { tag: "wired", pattern: /kablolu|wired/i },
    { tag: "gaming", pattern: /oyuncu|gaming|gamer|oyun|rgb|dpi\s*1[6-9]|dpi\s*[2-9]\d/i },
    { tag: "office", pattern: /ofis|sessiz|silent|ergonomik|dikey|vertical/i },
    { tag: "creative", pattern: /ergonomik|dikey|vertical|mx\s?master|tasarım/i },
  ],
  kulaklik: [
    { tag: "inear", pattern: /kulak\s?içi|in-?ear|earbud|tws|bluetooth kulaklık/i },
    { tag: "overear", pattern: /kulak\s?üstü|over-?ear|headset|bantlı/i },
    { tag: "gaming", pattern: /oyuncu|gaming|gamer|mikrofonlu|headset/i },
    { tag: "music", pattern: /anc|gürültü\s?engelleme|noise\s?cancel|hifi|müzik/i },
    { tag: "office", pattern: /ofis|toplantı|çağrı merkezi|call center/i },
  ],
  laptop: [
    { tag: "gaming", pattern: /gaming|oyuncu|rtx|gtx|nitro|tuf|rog|victus|katana/i },
    { tag: "office", pattern: /ofis|iş|business|thinkpad|vostro|ideapad|inspiron/i },
    { tag: "creative", pattern: /macbook|creator|studio|oled|rtx/i },
    { tag: "light", pattern: /air|slim|ince|hafif|13"|14"/i },
    { tag: "power", pattern: /rtx|i7|i9|ryzen\s?7|ryzen\s?9|17"|16"/i },
  ],
  "robot-supurge": [
    { tag: "mopping", pattern: /paspas|mop|ıslak|islak/i },
    { tag: "vacuum", pattern: /sadece süpür|kuru/i },
    // Yüksek emiş gücü halı için iyi bir gösterge.
    { tag: "carpet", pattern: /halı|carpet|\d{4,}\s?pa/i },
    { tag: "hardfloor", pattern: /parke|seramik|sert zemin/i },
    // "mixed" için kural yok: her şeye uyan bir kalıp, "halı" isteyen
    // kullanıcının önüne yalnızca "mixed" etiketli ürünler çıkarırdı.
  ],
};

/** Bir boyutta hiç etiket bulunamazsa uygulanan varsayılanlar. */
const TAG_FALLBACKS: Record<string, Record<string, string>> = {
  mouse: { connection: "wired" },
  kulaklik: { form: "overear" },
};

/**
 * Ürün başlığından etiketleri çıkarır.
 *
 * Etiketler KESİN değildir — başlık her özelliği yazmaz. Bu yüzden filtreleme
 * tarafında "etiketi olmayan boyut" eşleşme sayılır (bkz. fetch.ts).
 */
export function inferTags(category: string, title: string): string[] {
  const rules = TAG_RULES[category] ?? [];
  const tags = new Set<string>();

  for (const rule of rules) {
    if (rule.pattern.test(title)) tags.add(rule.tag);
  }

  // Boyut bazlı varsayılanlar: o boyutta hiç etiket yoksa doldur.
  const definition = findCategory(category);
  const fallbacks = TAG_FALLBACKS[category] ?? {};

  for (const question of definition?.questions ?? []) {
    const dimensionValues = question.options
      .map((option) => option.value)
      .filter((value) => value !== "any");

    const hasAny = dimensionValues.some((value) => tags.has(value));
    const fallback = fallbacks[question.id];

    if (!hasAny && fallback) tags.add(fallback);
  }

  return [...tags];
}

// ---------------------------------------------------------------------------
// Kategori doğrulama
// ---------------------------------------------------------------------------

/**
 * Aksesuar tuzakları: başlık kategori kelimesini içerse de ürün o değildir.
 * "laptop çantası" laptop aramasında çıkar ama laptop değildir; fiyatı düşük
 * olduğu için F/P sıralamasını da bozar.
 */
const ACCESSORY_TRAPS =
  /mouse\s?pad|mousepad|altlık|kılıf|çanta|stand|adaptör|şarj aleti|yedek parça|filtre seti|yedek fırça|askı|tutucu|koruyucu film/i;

/**
 * Türkçe ünsüz yumuşamasına dayanıklı kök.
 *
 * ANAHTAR KELİMELER SÖZLÜK BİÇİMİNDE gelir ("gözlük"), ürün başlıkları ise
 * kelimeyi EKLİ kullanır ("Gözlüğü"). Türkçede ek alan bir kelimenin son sert
 * sessizi yumuşar:
 *
 *   gözlük -> gözlüğü      kitap -> kitabı
 *   çocuk  -> çocuğu       kanat -> kanadı
 *
 * Bu yüzden düz `includes` ıskalıyordu: `"gözlüğü".includes("gözlük")` false.
 * Ölçülen etkisi ağırdı — "deniz gözlüğü" aramasında Akakçe'den gelen 32
 * üründen 31'i eleniyor, geriye yalnızca başlığında düz "Deniz" kelimesi geçen
 * tek ürün kalıyordu (2026-07-28).
 *
 * Çözüm son sessizi ATMAK: "gözlü" hem "gözlük" hem "gözlüğü" hem "gözlükleri"
 * içinde geçer. Bu, kelimeyi kısalttığı için biraz daha gevşek eşleşir — ama
 * bu süzgeç zaten KABA bir alaka filtresi; ince eleme seçim katmanında
 * yapılıyor (bkz. lib/chat/select.ts). Fazladan aday, kayıp adaydan iyidir.
 *
 * Üç harften kısa kelimelere dokunulmaz: "top"tan "to" üretmek her başlıkla
 * eşleşirdi.
 */
const MUTATING_FINALS = "kptç";
const MIN_STEM_LENGTH = 4;

function softStem(word: string): string {
  if (word.length < MIN_STEM_LENGTH) return word;
  return MUTATING_FINALS.includes(word.slice(-1)) ? word.slice(0, -1) : word;
}

/**
 * Arama sonuçları alakasız ürünler içerebilir ("mouse" araması mouse pad
 * getirir). Başlıkta plan anahtar kelimelerinden HİÇBİRİ geçmeyen ürünler elenir.
 *
 * Anahtar kelimeler artık kodda sabit değil, `CategoryPlan` içinden gelir —
 * böylece kullanıcının aradığı her ürün için çalışır.
 *
 * "En az biri" şartı bilinçli: "deniz gözlüğü" araması "Yüzücü Gözlüğü" da
 * getirebilir; ikisini de kabul etmek istiyoruz. Katı davranmak (hepsi geçsin)
 * gerçek sonuçların çoğunu elerdi.
 *
 * Çok kelimeli anahtarda ("deniz gözlüğü") kelimelerin HEPSİ aranır: tek
 * kelimesi tutan bir başlığı kabul etmek, o anahtarı tek kelimelik bir anahtar
 * gibi davranmaya indirgerdi.
 */
export function matchesCategory(keywords: string[], title: string): boolean {
  const normalized = title.toLocaleLowerCase("tr-TR");

  if (ACCESSORY_TRAPS.test(normalized)) return false;

  // Anahtar kelime yoksa eleme yapma — yanlış eleme, fazladan sonuçtan kötüdür.
  if (keywords.length === 0) return true;

  return keywords.some((keyword) => {
    const words = keyword
      .toLocaleLowerCase("tr-TR")
      .split(/\s+/)
      .filter(Boolean);

    if (words.length === 0) return false;

    return words.every((word) => normalized.includes(softStem(word)));
  });
}
