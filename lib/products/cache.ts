import type { CatalogProduct } from "./catalog";

/**
 * ---------------------------------------------------------------------------
 * Ürün önbelleği
 * ---------------------------------------------------------------------------
 * İki katman:
 *
 *   1. SORGU ÖNBELLEĞİ (bellek) — asıl mekanizma. Aynı arama tekrar geldiğinde
 *      pazaryerlerine hiç gidilmez. Scraping'i seyrekleştiren şey budur.
 *
 *   2. ProductCache TABLOSU (Prisma) — kalıcı kayıt. Fiyat geçmişi, analiz ve
 *      soğuk başlangıçta veri kaynağı olarak kullanılabilir. Yazma "en iyi
 *      çaba" ilkesiyle yapılır; başarısız olursa sohbet etkilenmez.
 *
 * Neden sorgu bazlı bellek önbelleği asıl mekanizma? Tablodan okumak için
 * kategori+bütçe sorgusu yazmak gerekir ve bu, pazaryerinin arama motorunun
 * yaptığı alaka sıralamasını yeniden üretemez. Sorgu anahtarı ise birebir
 * aynı sonucu verir.
 * ---------------------------------------------------------------------------
 */

/** Önbellek ömrü — `ProductCache.expiresAt` de bu süreyle kurulur. */
export const PRODUCT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 saat

/** Tabloya en fazla kaç ürün yazılacağı (yazma maliyetini sınırlar). */
const PERSIST_LIMIT = 40;

interface CacheEntry {
  products: CatalogProduct[];
  expiresAt: number;
}

/** HMR sırasında önbelleğin sıfırlanmaması için global üzerinde tutulur. */
const globalForCache = globalThis as unknown as {
  biomatchSearchCache?: Map<string, CacheEntry>;
};

const searchCache =
  globalForCache.biomatchSearchCache ?? new Map<string, CacheEntry>();

if (process.env.NODE_ENV !== "production") {
  globalForCache.biomatchSearchCache = searchCache;
}

/** Süresi geçmemiş önbellek kaydını döndürür. */
export function readSearchCache(key: string): CatalogProduct[] | null {
  const entry = searchCache.get(key);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }

  return entry.products;
}

export function writeSearchCache(key: string, products: CatalogProduct[]): void {
  searchCache.set(key, {
    products,
    expiresAt: Date.now() + PRODUCT_CACHE_TTL_MS,
  });
}

/**
 * Ürünleri `ProductCache` tablosuna yazar (upsert).
 *
 * Veritabanı yoksa sessizce atlanır. Hata durumunda loglanır ama fırlatılmaz:
 * bu bir yan işlemdir, kullanıcının sohbetini kesmemeli.
 */
export async function persistToProductCache(
  products: CatalogProduct[],
): Promise<void> {
  if (!process.env.DATABASE_URL || products.length === 0) return;

  try {
    const { prisma } = await import("@/lib/prisma");
    const expiresAt = new Date(Date.now() + PRODUCT_CACHE_TTL_MS);

    const rows = products.slice(0, PERSIST_LIMIT);

    await prisma.$transaction(
      rows.map((product) =>
        prisma.productCache.upsert({
          // (marketplace, externalId) doğal anahtar — bkz. prisma/schema.prisma
          where: {
            marketplace_externalId: {
              marketplace: product.marketplace,
              externalId: product.externalId,
            },
          },
          create: {
            marketplace: product.marketplace,
            externalId: product.externalId,
            name: product.name,
            brand: product.brand,
            category: product.category,
            imageUrl: product.imageUrl,
            productUrl: product.productUrl,
            price: product.price,
            rating: product.rating,
            reviewCount: product.reviewCount,
            sellerCount: product.sellerCount ?? null,
            inStock: product.inStock,
            expiresAt,
          },
          update: {
            name: product.name,
            brand: product.brand,
            imageUrl: product.imageUrl,
            productUrl: product.productUrl,
            price: product.price,
            rating: product.rating,
            reviewCount: product.reviewCount,
            sellerCount: product.sellerCount ?? null,
            inStock: product.inStock,
            fetchedAt: new Date(),
            expiresAt,
          },
        }),
      ),
    );
  } catch (cause) {
    console.warn("[cache] ProductCache yazılamadı.", cause);
  }
}
