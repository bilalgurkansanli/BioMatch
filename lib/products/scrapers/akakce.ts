import * as cheerio from "cheerio";

import { firecrawlHtml } from "./firecrawl";
import { isAllowedByRobots, ScrapeError } from "./http";
import { extractBrand } from "./parse";
import type { MarketplaceScraper, ScrapedProduct } from "./types";

/**
 * ---------------------------------------------------------------------------
 * Akakçe scraper
 * ---------------------------------------------------------------------------
 * Akakçe bir pazaryeri değil, fiyat KARŞILAŞTIRMA sitesi: her satır tek bir
 * ürünü ve o ürünü satan tüm mağazaların en ucuzunu gösterir. Diğer
 * scraper'larda elle yaptığımız "aynı ürünü farklı mağazalarda eşleştir" işini
 * kaynak zaten yapmış hâlde veriyor.
 *
 * AYRIŞTIRMA — neden CSS seçicisi yok?
 * Sayfa Astro ile üretiliyor ve ürün listesinin tamamı `<astro-island>`
 * etiketinin `props` niteliğinde JSON olarak gömülü geliyor. Bu, HTML
 * ayıklamaktan üç sebeple daha sağlam:
 *
 *   1. Sınıf adları her derlemede değişir (Hepsiburada'da bunu yaşıyoruz),
 *      framework'ün veri formatı değişmez.
 *   2. Fiyat ve satıcı sayısı SAYI olarak gelir — metinden ayrıştırma,
 *      binlik ayracı/kuruş hatası yok.
 *   3. Kartların bir kısmı istemcide yükleniyor ve HTML'de linksiz görünüyor
 *      (ölçüm: 30 karttan 7'si). JSON'da hepsi tam.
 *
 * Marka da hazır geliyor (`mkName`); `extractBrand` tahminine yalnızca alan
 * boşsa düşülür.
 *
 * ELDE OLMAYAN: puan ve yorum sayısı. Akakçe liste sayfasında hiç yok. Bu
 * yüzden `rating: null`, `reviewCount: 0` döner ve sıralama satıcı sayısı
 * (`sellerCount`) üzerinden yapılır — bkz. lib/recommendation/score.ts.
 * ---------------------------------------------------------------------------
 */

const BASE = "https://www.akakce.com";

/**
 * TEK BİR denemede beklenen süre.
 *
 * Ölçülen gerçek dağılım (2026-07-28):
 *   önbellek isabeti   ~1,1–1,7 sn   (olağan durum; `maxAge` 6 saat)
 *   soğuk çekim        ~4,3 sn
 *   ilk kez çekim      ~10,6 sn
 *   TAKILMA            13 sn+        Firecrawl yanıt vermiyor
 *
 * Son satır bu sabitin sebebi. Tek denemeli 13 sn'lik eski ayarda takılan bir
 * istek tüm bütçeyi yiyor, kullanıcıya boş liste dönüyordu — üstelik hemen
 * ardından yapılan deneme 1,4 sn'de başarılı oluyordu. Süreyi kısaltıp ikinci
 * bir hak vermek o takılmayı kullanıcıya hiç göstermiyor.
 *
 * 9 sn'DEN 13 sn'YE ÇIKARILDI. 9 sn, listedeki "ilk kez çekim" satırının
 * (~10,6 sn) ALTINDAYDI — yani daha önce hiç sorulmamış her kategori ilk
 * denemede kesin başarısız oluyordu. Üst üste üç böyle tur devre kesiciyi
 * açıyor ve uygulama, görselleri eksik olan eski pazaryeri scraper'larına
 * düşüyordu (gözlemlendi 2026-07-29: 5 üründen 3'ünde görsel yok, çünkü
 * Hepsiburada kartlarının yalnızca ilk ~12'si görselini sunucuda render
 * ediyor). Yani kısa zaman aşımının faturası boş liste değil, KÖTÜ VERİYDİ.
 */
export const AKAKCE_ATTEMPT_MS = 13_000;

/**
 * İKİNCİ denemenin süresi — bilerek çok kısa.
 *
 * İki deneme eşit tutulduğunda ikisi de aynı sebeple düşüyor: 6+6 sn'de
 * "kulaklık" gibi büyük bir kategori sayfası hiç yetişmiyor (gözlemlendi
 * 2026-07-28). Oysa ikinci denemenin işi ilkinden farklı — ilk deneme
 * bıraksak da Firecrawl işi sürdürüp kendi önbelleğine yazıyor
 * (`SERVER_TIMEOUT_MS`), ikinci deneme o önbellekten okuyor. Önbellek
 * okuması ~1,5 sn; 5 sn fazlasıyla yeter.
 *
 * Toplam 18 sn, `SCRAPE_BUDGET_MS`in (20 sn) altında.
 */
const AKAKCE_RETRY_MS = 5_000;

/**
 * Deneme sayısı.
 *
 * İkinci deneme ucuz: ilk denemeyi bıraksak da Firecrawl işi tamamlayıp kendi
 * önbelleğine yazıyor (bkz. firecrawl.ts — `SERVER_TIMEOUT_MS`), dolayısıyla
 * tekrar sorduğumuzda cevap saniyeler içinde geliyor.
 *
 * Bağlayıcı şart: iki denemenin TOPLAMI `SCRAPE_BUDGET_MS`in (14 sn) altında
 * kalmalı. Süreler eşit tutulduğunda bu şart sağlanamıyordu — 9+9 = 18 sn,
 * çağıranın bütçesi 14 sn'de iptal ediyor ve İKİNCİ deneme hiç
 * tamamlanamıyordu. Sonuç tek denemeli hâlden daha kötüydü: bütün bütçe
 * yanıyor, elde hiçbir şey kalmıyor ve üst üste üç turda devre kesici
 * açılıyordu (gözlemlendi 2026-07-28).
 *
 * Çözüm süreleri kısaltmak değil AYIRMAK oldu: 9 + 4 = 13 sn (bkz.
 * `AKAKCE_ATTEMPT_MS` ve `AKAKCE_RETRY_MS`). İkinci denemenin işi ilkinden
 * farklı — o yalnızca Firecrawl'un önbelleğini okuyor — bu yüzden kısa süre
 * ona yetiyor.
 */
const AKAKCE_ATTEMPTS = 2;

function searchUrl(query: string, page: number): string {
  const url = `${BASE}/arama/?q=${encodeURIComponent(query)}`;
  return page > 1 ? `${url}&p=${page}` : url;
}

// ---------------------------------------------------------------------------
// Kategori ve filtre URL'leri
// ---------------------------------------------------------------------------

/**
 * Akakçe'nin kategori sayfası ve filtre yolları — ölçülen davranış (2026-07-29):
 *
 *   /kulaklik.html                          kategori, 32 ürün
 *   /kulaklik/kulak-ici-kulaklik.html       nitelik filtresi, 32 ürün, 0 kulak üstü
 *   /kulaklik/kulak-ici-kulaklik.html/0-3000tl   -> 404, İKİSİ BİRLEŞMİYOR
 *
 * FİYAT BANDI ARTIK KULLANILMIYOR (2026-07-30).
 *
 * Bir dönem `/kulaklik.html/2000-6000tl` biçiminde bant ekleniyordu ve o gün
 * çalışıyordu. Bugün Akakçe'nin robots.txt'i bu yolu açıkça yasaklıyor:
 *
 *   Disallow: /*tl$
 *
 * Bizim robots denetimimiz (bkz. scrapers/http.ts) haklı olarak isteği hiç
 * göndermiyordu, ama bunun sonucu SESSİZDİ: bantlı her istek "0 ürün" gibi
 * görünüyor, akış aramaya geri düşüyor ve BÜTÇELİ HER ARAMA fazladan bir tur
 * ödüyordu (ölçüldü 2026-07-30 — kategori sayfası hiç okunamıyordu).
 *
 * Kaybımız yok: bütçe zaten kendi kodumuzda süzülüyor (bkz. fetch.ts,
 * `matchesBudget` ve bütçe tabanı merdiveni) ve bizim bütçemiz bir tavan değil
 * hedef bandı — `0-3000tl` onu zaten ifade edemiyordu.
 */
export function categoryUrl(
  slug: string,
  filterUrlForm: string | null,
  page: number,
): string {
  const path = filterUrlForm ? `${slug}/${filterUrlForm}.html` : `${slug}.html`;

  const url = `${BASE}/${path}`;
  return page > 1 ? `${url}?p=${page}` : url;
}

/**
 * Ürün URL'inden kategori yolunu okur: "/klavye/en-ucuz-...,123.html" -> "klavye"
 *
 * Kategori keşfinin FAZLADAN İSTEK GEREKTİRMEMESİNİN sebebi bu: slug zaten
 * yaptığımız arama sonucunun içinde geliyor.
 */
export function categorySlugOf(productUrl: string): string | null {
  const match = /^\/?([a-z0-9-]+)\//i.exec(productUrl);
  if (!match) return null;

  const slug = match[1].toLowerCase();
  // "en-ucuz-..." bir ürün yolu, kategori değil.
  return slug.startsWith("en-ucuz") ? null : slug;
}

/**
 * Bir ürün kümesinin EN SIK geçen kategori yolunu döndürür.
 *
 * Çoğunluk aranıyor çünkü arama sonucu karışık gelir: "klavye" araması hem
 * `/klavye/` hem `/klavye-mouse-seti/` ürünleri getiriyor (ölçüldü). Azınlıkta
 * kalan yol seçilseydi kullanıcı klavye ararken set sayfasına düşerdi.
 */
/** Türkçe terimi Akakçe yol biçimine çevirir: "kulaklık" -> "kulaklik". */
export function slugify(term: string): string {
  return term
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
}

/**
 * Öğrenilen yolu KULLANICININ SORDUĞU genellikte tutar.
 *
 * Gözlemlenen sorun: "kulaklık" araması ağırlıkla `/bluetooth-kulaklik/`
 * ürünleri döndürüyor (piyasada onlar baskın). Çoğunluk kuralı bu yolu seçince
 * kullanıcı "kulaklık" derken sessizce yalnızca Bluetooth modelleri görüyordu —
 * kablolu olanlar hiç listeye girmiyordu.
 *
 * Sessiz daraltma, yanlış ürün göstermek kadar kötü: kullanıcı eksik bir
 * listeye bakıp "en uygunu buymuş" diye karar veriyor. Bu yüzden yol,
 * kullanıcının terimiyle biten bir NİTELEYİCİ taşıyorsa niteleyici atılır ve
 * genel kategoriye çıkılır.
 *
 * Genel yol Akakçe'de yoksa çekim boş döner ve akış aramaya geri düşer
 * (bkz. lib/products/fetch.ts) — yani yanlış tahminin bedeli bir tur, sessiz
 * bir eksiklik değil.
 */
export function generalizeSlug(slug: string, searchTerm: string): string {
  const general = slugify(searchTerm);
  if (!general || slug === general) return slug;

  return slug.endsWith(`-${general}`) ? general : slug;
}

/**
 * Kategori yolu OLAMAYACAK ilk yol parçaları.
 *
 * Bu liste bir üretim arızasının kalıntısı (gözlemlendi 2026-07-30): 14
 * kategori profilinin 6'sında Akakçe yolu olarak `tr` ya da `dp` yazıyordu.
 * İkisi de Akakçe'ye ait değil — `dp` Amazon'un ürün yolu (`/dp/B0...`), `tr`
 * ise MediaMarkt gibi sitelerin dil öneki (`/tr/product/...`). Asıl hata
 * aşağıdaki `dominantCategorySlug` içinde düzeltildi (artık yalnızca Akakçe
 * ürünleri oy veriyor); bu liste ikinci kemer.
 *
 * Zararın büyüklüğü şuradan geliyordu: bir kez yazılan yol her aramada
 * `akakce.com/tr/...` isteğine dönüşüyor, 404 alıyor, saniyeler yanıyor ve
 * kategori sayfası filtreleri hiç kurulamıyordu.
 */
const NON_CATEGORY_SLUGS = new Set([
  "tr", "en", "de", "www", "com", "net", "dp", "gp", "b", "p", "s",
  "ara", "arama", "urun", "product", "search", "sr",
]);

/**
 * Bu yol gerçekten bir Akakçe kategorisi olabilir mi?
 *
 * DIŞARI AÇIK: hem öğrenirken (yazmadan önce) hem okurken kullanılıyor.
 * Okurken de bakılması şart — veritabanında zaten yazılmış bozuk satırlar var
 * ve onların kendiliğinden düzelmesinin tek yolu bu.
 */
export function isUsableCategorySlug(slug: string | null): slug is string {
  if (!slug) return false;
  if (slug.length < 3) return false;
  if (NON_CATEGORY_SLUGS.has(slug)) return false;

  // Yalnızca rakamdan oluşan parça bir kategori değil, kimliktir.
  return !/^\d+$/.test(slug);
}

export function dominantCategorySlug(
  products: { productUrl: string; marketplace?: string }[],
): string | null {
  const counts = new Map<string, number>();

  for (const product of products) {
    /**
     * YALNIZCA AKAKÇE ÜRÜNLERİ OY VERİR.
     *
     * Buradaki eksik kontrol gerçek bir arızaya yol açtı (2026-07-30).
     * `buildPool` bu fonksiyona `searchAllMarketplaces` çıktısını veriyor ve o
     * çıktı, Akakçe düştüğünde YEDEK pazaryerlerinin ürünlerini taşıyor. Onların
     * adreslerinden okunan ilk yol parçası (`/dp/`, `/tr/`) Akakçe kategorisi
     * diye kaydediliyordu.
     *
     * Sonuç bir kısır döngüydü: Akakçe bir kez tökezliyor -> yedeğe düşülüyor
     * -> o kategoriye bozuk yol yazılıyor -> sonraki HER arama 404 alıp saniye
     * harcıyor -> bütçe taşıyor -> yine yedeğe düşülüyor. Kullanıcı tarafındaki
     * belirtisi, görselleri eksik Hepsiburada listeleriydi.
     */
    if (product.marketplace !== undefined && product.marketplace !== "AKAKCE") {
      continue;
    }

    let path = product.productUrl;
    try {
      const parsed = new URL(product.productUrl, BASE);

      // Mutlak adres başka bir siteye gidiyorsa Akakçe yolu taşımıyor demektir.
      if (!parsed.host.endsWith("akakce.com")) continue;

      path = parsed.pathname;
    } catch {
      /* göreli yol; olduğu gibi kullan */
    }

    const slug = categorySlugOf(path);
    if (isUsableCategorySlug(slug)) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }

  let best: string | null = null;
  let bestCount = 0;
  for (const [slug, count] of counts) {
    if (count > bestCount) {
      best = slug;
      bestCount = count;
    }
  }

  return best;
}

/** Akakçe'nin bir kategori için sunduğu filtre grubu. */
export interface AkakceFilterGroup {
  /** Grubun Türkçe adı: "Türü", "Bağlantı Türü", "Özellikler". */
  group: string;
  options: { label: string; urlForm: string }[];
}

/**
 * Kategori sayfasından filtre sözlüğünü çıkarır.
 *
 * `urlForm` alanı BOŞ OLAN seçenekler atılır. Akakçe bazı filtreleri yalnızca
 * arayüzde uyguluyor (Aktif Gürültü Önleme, Ürün Puanı, bazı renkler) ve
 * onların URL karşılığı yok — listeye alınsalardı var olmayan bir adrese
 * gidip 404 alırdık.
 */
export function extractFilterGroups(html: string): AkakceFilterGroup[] {
  const $ = cheerio.load(html);

  for (const element of $("astro-island[props]").toArray()) {
    const raw = $(element).attr("props");
    if (!raw) continue;

    let decoded: unknown;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        continue;
      }
      decoded = decodeFields(parsed as Record<string, unknown>);
    } catch {
      continue;
    }

    const groups = findFilterGroups(decoded);
    if (groups && groups.length > 0) return groups;
  }

  return [];
}

/**
 * `filterGroups` alanını ADIYLA arar.
 *
 * Ürün listesi ŞEKİLLE aranıyor (bkz. `isListing`) çünkü orada alan yolu
 * sayfadan sayfaya değişiyor. Burada tersi geçerli: alan adı sabit
 * (`filterGroups`, doğrulandı 2026-07-29) ama ŞEKLİ ayırt edici değil —
 * `{ name, filters }` kalıbı sayfada başka yerlerde de geçiyor ve şekil
 * eşlemesi yanlış diziyi bulup boş sözlük döndürüyordu.
 *
 * Derinlik sınırı geniş: kategori sayfasında yol
 * `initialData.components[].data[]...filterGroups` şeklinde ve uzun.
 */
const MAX_FILTER_DEPTH = 14;

function findFilterGroups(node: unknown, depth = 0): AkakceFilterGroup[] | null {
  if (depth > MAX_FILTER_DEPTH || node === null || typeof node !== "object") {
    return null;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFilterGroups(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (key === "filterGroups" && Array.isArray(value)) {
      const groups = value
        .map(toFilterGroup)
        .filter((group): group is AkakceFilterGroup => group !== null);

      // Yalnızca URL karşılığı OLAN seçenekler işimize yarıyor.
      const usable = groups.filter((group) => group.options.length > 0);
      if (usable.length > 0) return usable;
    }

    const found = findFilterGroups(value, depth + 1);
    if (found) return found;
  }

  return null;
}

function toFilterGroup(value: unknown): AkakceFilterGroup | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;

  const record = value as Record<string, unknown>;
  const group = record.name;
  const filters = record.filters;

  if (typeof group !== "string" || !Array.isArray(filters)) return null;

  const options: AkakceFilterGroup["options"] = [];

  for (const entry of filters) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) continue;

    const option = entry as Record<string, unknown>;
    const label = option.name;
    const urlForm = option.urlForm;

    if (typeof label === "string" && typeof urlForm === "string" && urlForm) {
      options.push({ label, urlForm });
    }
  }

  return { group, options };
}

// ---------------------------------------------------------------------------
// Astro island çözümleme
// ---------------------------------------------------------------------------

/**
 * Astro, bileşen props'unu `[tip, değer]` çiftleri olarak serileştirir.
 * İhtiyacımız olan iki tip var:
 *
 *   0 — düz değer. Nesne ise ALANLARI DA kodludur, özyinelemeli çözülür.
 *   1 — dizi. Elemanların her biri ayrı ayrı kodludur.
 *
 * Tanımadığımız tipler (Date, Map, BigInt…) ham değeriyle geçirilir: bu
 * kaynakta geçmiyorlar ve tanımadığı bir tipte patlayan bir çözücü, alakasız
 * bir alan yüzünden tüm listeyi kaybettirirdi.
 */
function decodeIsland(node: unknown): unknown {
  if (!Array.isArray(node) || node.length !== 2 || typeof node[0] !== "number") {
    return node;
  }

  const [type, value] = node as [number, unknown];

  if (type === 1) {
    return Array.isArray(value) ? value.map(decodeIsland) : value;
  }

  if (type === 0 && value !== null && typeof value === "object" && !Array.isArray(value)) {
    return decodeFields(value as Record<string, unknown>);
  }

  return value;
}

/**
 * Bir nesnenin ALANLARINI çözer.
 *
 * Ayrı bir fonksiyon olmasının sebebi en dış `props` nesnesi: o, kodlu bir
 * `[tip, değer]` çifti DEĞİL, düz bir nesnedir — kodlama yalnızca alanlarında
 * başlar. `decodeIsland` doğrudan ona verilirse "dizi değil" deyip nesneyi
 * olduğu gibi geri döndürür ve altındaki hiçbir şey çözülmez.
 */
function decodeFields(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, decodeIsland(value)]),
  );
}

/** Akakçe'nin ürün nesnesi — yalnızca kullandığımız alanlar. */
interface AkakceListing {
  /** Akakçe ürün kodu; URL'in sonundaki sayıyla aynı. */
  code?: unknown;
  name?: unknown;
  /** Marka adı. Kaynağın kendi verisi, başlıktan tahmin değil. */
  mkName?: unknown;
  price?: unknown;
  /** Bu ürünü satan mağaza sayısı — "+20 FİYAT" rozetinin sayısı. */
  countOfPrices?: unknown;
  imageUrl?: unknown;
  /** Siteye göreli yol: "/deniz-gozlugu/en-ucuz-...,929408802.html" */
  url?: unknown;
}

/**
 * Sayfadaki island'lardan ürün listesini bulur.
 *
 * Belirli bir bileşen adı (`SearchWrapper`) aranmaz: arama sayfası ile
 * kategori sayfası farklı bileşenler kullanıyor ve isimleri değişebilir.
 * Bunun yerine "içinde `productList.products` olan ilk island" aranır —
 * aradığımız şeyin ADI değil ŞEKLİ sabittir.
 */
function extractListings(html: string): AkakceListing[] {
  const $ = cheerio.load(html);

  for (const element of $("astro-island[props]").toArray()) {
    // cheerio nitelik değerindeki `&quot;` kaçışlarını zaten çözer.
    const raw = $(element).attr("props");
    if (!raw) continue;

    let decoded: unknown;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        continue;
      }
      decoded = decodeFields(parsed as Record<string, unknown>);
    } catch {
      continue; // JSON değilse bu island bizimki değildir.
    }

    const products = findProducts(decoded);
    if (products) return products;
  }

  return [];
}

/**
 * Bir değer ürün listelemesi mi?
 *
 * Aramanın ölçütü ALAN ADI değil ŞEKİL. Sebep: Akakçe sorguya göre iki farklı
 * sayfa döndürüyor ve ikisinin veri yolu ayrı —
 *
 *   arama sayfası    : searchData.productList.products
 *   kategori sayfası : initialData.components[].data[].productList.products
 *
 * "çocuk deniz gözlüğü" gibi bir kategoriye tam oturan sorgu ikinciye
 * yönleniyor. Tek bir yola bel bağlayan bir ayrıştırıcı bu sorgularda sessizce
 * 0 ürün döndürüyordu (ölçüm 2026-07-28).
 */
function isListing(value: unknown): value is AkakceListing {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;

  const record = value as Record<string, unknown>;
  return (
    typeof record.url === "string" &&
    typeof record.name === "string" &&
    record.price !== undefined
  );
}

/** Çözülmüş ağaçta ürün listesini arar; ilk bulduğu kazanır. */
function findProducts(node: unknown, depth = 0): AkakceListing[] | null {
  if (depth > 10 || node === null || typeof node !== "object") return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProducts(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = node as Record<string, unknown>;

  if (Array.isArray(record.products) && record.products.some(isListing)) {
    return record.products.filter(isListing);
  }

  for (const value of Object.values(record)) {
    const found = findProducts(value, depth + 1);
    if (found) return found;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Scraper
// ---------------------------------------------------------------------------

function toProduct(listing: AkakceListing): ScrapedProduct | null {
  const code = listing.code;
  const path = listing.url;
  const name = typeof listing.name === "string" ? listing.name.trim() : "";
  const price = Number(listing.price);

  if (typeof code !== "number" && typeof code !== "string") return null;
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  if (!name) return null;
  if (!Number.isFinite(price) || price <= 0) return null;

  const brand = typeof listing.mkName === "string" ? listing.mkName.trim() : "";
  const sellerCount = Number(listing.countOfPrices);

  return {
    marketplace: "AKAKCE",
    externalId: String(code),
    name,
    brand: brand || extractBrand(name),
    price,
    /**
     * Akakçe liste sayfası puan/yorum yayımlamıyor. `0` yerine `null` demek
     * ile "puanı yok" ile "puanı sıfır" ayrımı korunur — skorlama motoru bu
     * ikisine farklı davranıyor (bkz. filterLowConfidence).
     */
    rating: null,
    reviewCount: 0,
    sellerCount: Number.isFinite(sellerCount) ? Math.max(1, sellerCount) : 1,
    imageUrl: typeof listing.imageUrl === "string" ? listing.imageUrl : null,
    productUrl: `${BASE}${path}`,
  };
}

/** HTML'den ürünleri çıkarır. Ağ erişimi yok — testler fixture ile çağırır. */
export function parseAkakceHtml(html: string): ScrapedProduct[] {
  return extractListings(html)
    .map(toProduct)
    .filter((product): product is ScrapedProduct => product !== null);
}

export const akakceScraper: MarketplaceScraper = {
  marketplace: "AKAKCE",
  enabled: true,
  queryStyle: "plain",

  async search(query, signal, page): Promise<ScrapedProduct[]> {
    const url = searchUrl(query, page);

    /**
     * Sayfayı Firecrawl çekiyor ama isteği İSTEYEN biziz; robots.txt sorumluluğu
     * aracıya devredilmez. Akakçe `/arama/` yolunu `User-agent: *` için açık
     * bırakıyor (doğrulandı 2026-07-28) — bu kontrol, o gün değişirse sessizce
     * ihlal etmeyi engeller.
     */
    if (!(await isAllowedByRobots(url))) {
      throw new ScrapeError(`robots.txt bu yolu yasaklıyor: ${url}`);
    }

    return parseAkakceHtml(await fetchWithRetry(url, signal));
  },
};

/**
 * Akakçe'nin KATEGORİ sayfasından ürün çeker.
 *
 * Aramadan farkı ve varlık sebebi: `filterUrlForm` verildiğinde ürünler
 * Akakçe'nin kendi sınıflandırmasına göre önceden süzülmüş gelir. "Kulak içi"
 * seçen kullanıcıya kulak üstü kulaklık göstermek bu yolda İMKÂNSIZ — başlık
 * okumaya, anahtar kelimeye ya da modelin dikkatine bağlı değil (ölçüldü
 * 2026-07-29: 32 üründen 0 tanesi kulak üstü).
 */
export async function fetchAkakceCategory(
  slug: string,
  filterUrlForm: string | null,
  signal: AbortSignal,
  page: number,
): Promise<ScrapedProduct[]> {
  const url = categoryUrl(slug, filterUrlForm, page);

  if (!(await isAllowedByRobots(url))) {
    throw new ScrapeError(`robots.txt bu yolu yasaklıyor: ${url}`);
  }

  return parseAkakceHtml(await fetchWithRetry(url, signal));
}

/** Kategori sayfasının filtre sözlüğünü okur. */
export async function fetchAkakceFilters(
  slug: string,
  signal: AbortSignal,
): Promise<AkakceFilterGroup[]> {
  const url = categoryUrl(slug, null, 1);

  /**
   * Sessiz boş dönüş YOK. Bu fonksiyon bir kez sessizce `[]` döndürdüğünde
   * sistem "bu kategoride filtre yok" sanıp filtresiz çalışmaya devam ediyor —
   * yani en güçlü doğruluk katmanı hiç fark edilmeden kapanıyor. Sebebi
   * loglanmazsa bunu ancak yanlış ürün önerildiğinde anlarız.
   */
  if (!(await isAllowedByRobots(url))) {
    console.warn(`[akakce] robots.txt filtre sayfasını engelliyor: ${url}`);
    return [];
  }

  const groups = extractFilterGroups(await fetchWithRetry(url, signal));

  if (groups.length === 0) {
    console.warn(`[akakce] Filtre sözlüğü boş çıktı: ${url}`);
  }

  return groups;
}

/**
 * Sayfayı çeker, geçici bir arıza olursa bir kez daha dener.
 *
 * Neden gerekli: ölçülen arıza biçimi "takılma" — istek 13 sn boyunca yanıt
 * vermiyor, hemen ardından yapılan aynı istek 1,4 sn'de dönüyor. Tek denemeli
 * hâlde bu, kullanıcıya BOŞ LİSTE olarak yansıyordu; asistan da bunu "aradığın
 * kriterlere uyan ürün yok" diye sunuyordu. Yani geçici bir ağ arızası,
 * kullanıcının bütçesinin suçu gibi görünüyordu.
 *
 * Kota hatalarında (402/429) tekrar denenmez: sorun kaynakta değil bizim
 * hesabımızda, ikinci istek de aynı duvara çarpar ve bütçeyi boşa harcar.
 */
async function fetchWithRetry(
  url: string,
  signal: AbortSignal,
): Promise<string> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= AKAKCE_ATTEMPTS; attempt++) {
    const timeoutMs = attempt === 1 ? AKAKCE_ATTEMPT_MS : AKAKCE_RETRY_MS;

    try {
      return await firecrawlHtml(url, signal, timeoutMs);
    } catch (cause) {
      lastError = cause;

      const status = cause instanceof ScrapeError ? cause.status : undefined;
      const quotaProblem = status === 402 || status === 429;

      // Çağıran vazgeçtiyse ısrar etmenin anlamı yok.
      if (quotaProblem || signal.aborted || attempt === AKAKCE_ATTEMPTS) break;

      console.warn(
        `[akakce] ${attempt}. deneme başarısız, tekrar deneniyor: ` +
          `${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
  }

  throw lastError;
}
