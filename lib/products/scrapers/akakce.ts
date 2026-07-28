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
 */
export const AKAKCE_ATTEMPT_MS = 9_000;

/**
 * İKİNCİ denemenin süresi — bilerek çok kısa.
 *
 * İki deneme eşit tutulduğunda ikisi de aynı sebeple düşüyor: 6+6 sn'de
 * "kulaklık" gibi büyük bir kategori sayfası hiç yetişmiyor (gözlemlendi
 * 2026-07-28). Oysa ikinci denemenin işi ilkinden farklı — ilk deneme
 * bıraksak da Firecrawl işi sürdürüp kendi önbelleğine yazıyor
 * (`SERVER_TIMEOUT_MS`), ikinci deneme o önbellekten okuyor. Önbellek
 * okuması ~1,5 sn; 4 sn fazlasıyla yeter.
 *
 * Toplam 13 sn, `SCRAPE_BUDGET_MS`in (14 sn) altında.
 */
const AKAKCE_RETRY_MS = 4_000;

/**
 * Deneme sayısı.
 *
 * İkinci deneme ucuz: ilk denemeyi bıraksak da Firecrawl işi tamamlayıp kendi
 * önbelleğine yazıyor (bkz. firecrawl.ts — `SERVER_TIMEOUT_MS`), dolayısıyla
 * tekrar sorduğumuzda cevap saniyeler içinde geliyor.
 *
 * Deneme süresi `SCRAPE_BUDGET_MS`in (14 sn) YARISINDAN AZ olmak zorunda.
 * 9 sn'de bu şart bozuluyordu: iki deneme 18 sn ediyor, çağıranın bütçesi
 * 14 sn'de iptal ediyor ve İKİNCİ deneme hiç tamamlanamıyordu. Sonuç, tek
 * denemeli hâlden daha kötüydü — bütün bütçe yanıyor, elde hiçbir şey
 * kalmıyor ve üst üste üç turda devre kesici açılıyordu (gözlemlendi
 * 2026-07-28). 6 sn ile iki deneme 12 sn: bütçeye sığıyor.
 */
const AKAKCE_ATTEMPTS = 2;

function searchUrl(query: string, page: number): string {
  const url = `${BASE}/arama/?q=${encodeURIComponent(query)}`;
  return page > 1 ? `${url}&p=${page}` : url;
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
