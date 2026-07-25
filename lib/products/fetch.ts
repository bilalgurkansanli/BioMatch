import { after } from "next/server";

import type { CategoryPlan } from "@/lib/chat/plan";

import { CATALOG, type CatalogProduct } from "./catalog";
import {
  persistToProductCache,
  readSearchCache,
  writeSearchCache,
} from "./cache";
import { buildSearchQuery, cacheKey } from "./query";
import { inferTags, matchesCategory } from "./scrapers/parse";
import {
  isScrapingEnabled,
  searchAllMarketplaces,
  type ScrapedProduct,
} from "./scrapers";
import type { Marketplace } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Ürün getirme orkestrasyonu
 * ---------------------------------------------------------------------------
 * Sıra:
 *
 *   1. Sorgu önbelleği  — varsa hiç ağa çıkma
 *   2. Canlı scraping   — etkin pazaryerlerinde paralel arama
 *   3. Mock katalog     — hepsi başarısızsa uygulama yine de çalışsın
 *
 * Ardından bütçe ve tercih filtreleri, gerekirse gevşetilerek uygulanır.
 * ---------------------------------------------------------------------------
 */

export interface ProductQuery {
  /** Kategori planı: etiket, arama terimi, anahtar kelimeler, sorular. */
  plan: CategoryPlan;
  budgetMin?: number | null;
  budgetMax?: number | null;
  /** Plan sorularının cevapları: { usage: "gaming", connection: "wireless" } */
  preferences?: Record<string, string>;
}

export interface ProductQueryResult {
  products: CatalogProduct[];
  /** Filtrenin gevşetilip gevşetilmediği. */
  relaxed: "none" | "preferences" | "budget";
  /** Verinin nereden geldiği — kullanıcıya şeffaflık için. */
  source: "live" | "cache" | "mock";
  /** Başarısız olan pazaryerleri; loglanır, kullanıcıya gösterilmez. */
  failures: { marketplace: Marketplace; error: string }[];
}

/**
 * Tüm pazaryeri aramaları için toplam süre bütçesi.
 *
 * 6 sn, sağlıklı bir yanıtın (ölçülen: 1,3–2,4 sn) iki katından fazlası ama
 * kullanıcıyı bekletmeyecek kadar kısa. Önceki 12 sn'lik değer, site
 * yavaşlatma tuzağına düştüğünde her turu 12 sn bekletiyordu — sohbet için
 * kabul edilemez. Bütçe aşılırsa mock kataloğa düşülür, sohbet akar.
 */
const SCRAPE_BUDGET_MS = 6_000;

/** Üst bütçeye tanınan tolerans (bkz. conversation.ts — kullanıcıya bildirilir). */
const BUDGET_TOLERANCE = 0.1;

// ---------------------------------------------------------------------------
// Normalleştirme
// ---------------------------------------------------------------------------

/** Çekilmiş ham ürünü uygulama genelinde kullanılan tipe çevirir. */
function normalize(
  scraped: ScrapedProduct,
  category: string,
): CatalogProduct {
  return {
    externalId: scraped.externalId,
    marketplace: scraped.marketplace,
    name: scraped.name,
    brand: scraped.brand,
    category,
    price: scraped.price,
    rating: scraped.rating,
    reviewCount: scraped.reviewCount,
    // Arama sonuçlarında yalnızca satıştaki ürünler listelenir.
    inStock: true,
    imageUrl: scraped.imageUrl ?? `/products/${category}.svg`,
    productUrl: scraped.productUrl,
    // Teknik özellikler ürün sayfasında; arama sonucundan güvenilir çıkarılamaz.
    specs: {},
    tags: inferTags(category, scraped.name),
  };
}

// ---------------------------------------------------------------------------
// Filtreler
// ---------------------------------------------------------------------------

function matchesBudget(
  product: CatalogProduct,
  min: number | null | undefined,
  max: number | null | undefined,
): boolean {
  if (typeof min === "number" && product.price < min) return false;
  if (typeof max === "number" && product.price > max * (1 + BUDGET_TOLERANCE)) {
    return false;
  }
  return true;
}

/**
 * Tercih filtresi.
 *
 * Kilit kural: bir ürünün o BOYUTTA hiç etiketi yoksa eşleşme sayılır.
 * Etiketler ürün başlığından çıkarılır ve başlık her özelliği yazmaz —
 * "bilinmiyor" ile "uyuşmuyor" aynı şey değildir. Katı davranmak, canlı
 * veride sonuçların çoğunu haksız yere elerdi.
 */
function matchesPreferences(
  product: CatalogProduct,
  preferences: Record<string, string>,
  plan: CategoryPlan,
): boolean {
  for (const [questionId, wanted] of Object.entries(preferences)) {
    if (!wanted || wanted === "any") continue;

    const question = plan.questions.find((q) => q.id === questionId);
    if (!question) continue;

    const dimensionValues = question.options
      .map((option) => option.value)
      .filter((value) => value !== "any");

    const productValues = product.tags.filter((tag) =>
      dimensionValues.includes(tag),
    );

    // Bu boyutta bilgi yok -> eleme.
    if (productValues.length === 0) continue;

    if (!productValues.includes(wanted)) return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Havuz oluşturma
// ---------------------------------------------------------------------------

/**
 * Kategoriye ait aday ürün havuzunu döndürür: önbellek -> canlı -> mock.
 */
async function buildPool(
  plan: CategoryPlan,
  preferences: Record<string, string>,
): Promise<Pick<ProductQueryResult, "products" | "source" | "failures">> {
  const searchQuery = buildSearchQuery(plan, preferences);
  const key = cacheKey(plan.key, searchQuery);

  const cached = readSearchCache(key);
  if (cached) {
    return { products: cached, source: "cache", failures: [] };
  }

  /**
   * Mock katalog yalnızca küratörlü dört kategoriyi kapsar. Kullanıcı başka
   * bir ürün aradıysa yedek havuz boştur — bu doğru davranış: uydurma ürün
   * göstermektense "bulamadım" demek gerekir.
   */
  const mockPool = CATALOG.filter((product) => product.category === plan.key);

  if (!isScrapingEnabled()) {
    return { products: mockPool, source: "mock", failures: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCRAPE_BUDGET_MS);

  try {
    const results = await searchAllMarketplaces(searchQuery, controller.signal);

    const failures = results
      .filter((result) => result.error)
      .map((result) => ({
        marketplace: result.marketplace,
        error: result.error as string,
      }));

    for (const result of results) {
      console.info(
        `[scrape] ${result.marketplace} q="${searchQuery}" ` +
          `${result.products.length} ürün ${result.durationMs}ms` +
          (result.error ? ` hata="${result.error}"` : ""),
      );
    }

    const products = results
      .flatMap((result) => result.products)
      // Arama motoru alakasız ürün getirebilir (mouse pad, kılıf, çanta).
      .filter((scraped) => matchesCategory(plan.keywords, scraped.name))
      .map((scraped) => normalize(scraped, plan.key));

    if (products.length === 0) {
      // Hepsi başarısız ya da hiç sonuç yok: mock veriyle devam et.
      return { products: mockPool, source: "mock", failures };
    }

    writeSearchCache(key, products);

    // Kalıcı kayıt yanıtı bekletmemeli; yanıt gönderildikten sonra çalışır.
    after(() => persistToProductCache(products));

    return { products, source: "live", failures };
  } catch (cause) {
    console.error("[scrape] Beklenmeyen hata, mock veriye düşülüyor.", cause);
    return { products: mockPool, source: "mock", failures: [] };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Giriş noktası
// ---------------------------------------------------------------------------

/**
 * Sorguya uyan ürünleri getirir.
 *
 * Filtre gevşetme: katı filtre hiç sonuç bırakmazsa önce tercihler, sonra
 * bütçe gevşetilir. Boş liste dönmektense "tam uyan yok, en yakınları bunlar"
 * demek daha faydalıdır.
 */
export async function fetchProducts(
  query: ProductQuery,
): Promise<ProductQueryResult> {
  const preferences = query.preferences ?? {};
  const pool = await buildPool(query.plan, preferences);

  const available = pool.products.filter((product) => product.inStock);

  const strict = available.filter(
    (product) =>
      matchesBudget(product, query.budgetMin, query.budgetMax) &&
      matchesPreferences(product, preferences, query.plan),
  );
  if (strict.length > 0) {
    return { ...pool, products: strict, relaxed: "none" };
  }

  // 1. gevşetme: tercihleri yok say, bütçeye sadık kal.
  const budgetOnly = available.filter((product) =>
    matchesBudget(product, query.budgetMin, query.budgetMax),
  );
  if (budgetOnly.length > 0) {
    return { ...pool, products: budgetOnly, relaxed: "preferences" };
  }

  // 2. gevşetme: bütçeyi de yok say.
  return { ...pool, products: available, relaxed: "budget" };
}
