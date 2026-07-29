import { afterResponse } from "./after-response";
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

/** Süresi geçmemiş BELLEK kaydını döndürür. */
function readMemory(key: string): CatalogProduct[] | null {
  const entry = searchCache.get(key);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }

  return entry.products;
}

function writeMemory(key: string, products: CatalogProduct[]): void {
  searchCache.set(key, {
    products,
    expiresAt: Date.now() + PRODUCT_CACHE_TTL_MS,
  });
}

/**
 * Önbelleği okur: önce bellek, sonra veritabanı.
 *
 * VERİTABANI KATMANI ŞART. Bellek katmanı tek başınayken şu oluyordu: Vercel
 * her soğuk başlangıçta belleği sıfırlıyor, aynı "kulaklık" araması yeniden
 * Firecrawl'a gidiyor ve elimizdeki en kıt kaynak — kredi — yanıyordu. Tablo
 * yazılıyor ama HİÇ OKUNMUYORDU; yani önbellek üretimde fiilen yoktu.
 *
 * Veritabanından okunan kayıt belleğe de yazılır: aynı örneğin sonraki
 * isteklerinde tur atlanır.
 */
export async function readSearchCache(
  key: string,
): Promise<CatalogProduct[] | null> {
  const cached = readMemory(key);
  if (cached) return cached;

  if (!process.env.DATABASE_URL) return null;

  try {
    const { prisma } = await import("@/lib/prisma");

    const row = await prisma.searchCache.findUnique({
      where: { key },
      select: { products: true, expiresAt: true },
    });

    if (!row || row.expiresAt.getTime() < Date.now()) return null;

    const products = row.products as unknown as CatalogProduct[];
    if (!Array.isArray(products) || products.length === 0) return null;

    writeMemory(key, products);
    return products;
  } catch (cause) {
    // Önbellek okunamıyorsa canlı sorguya düş; sohbet aksamasın.
    console.warn("[cache] Arama önbelleği okunamadı.", cause);
    return null;
  }
}

/**
 * Önbelleğe yazar: bellek ANINDA, veritabanı "en iyi çaba".
 *
 * Veritabanı yazımı beklenmez (`void`): yanıt süresine eklenmesi için bir sebep
 * yok, kaybı da yalnızca bir sonraki soğuk başlangıçta fazladan bir sorgu.
 */
export function writeSearchCache(key: string, products: CatalogProduct[]): void {
  writeMemory(key, products);

  if (!process.env.DATABASE_URL || products.length === 0) return;

  afterResponse(async () => {
    try {
      const { prisma } = await import("@/lib/prisma");
      const expiresAt = new Date(Date.now() + PRODUCT_CACHE_TTL_MS);

      // Yazılan ürün sayısı sınırlı: JSONB satırı şişmesin.
      const payload = JSON.parse(
        JSON.stringify(products.slice(0, PERSIST_LIMIT)),
      ) as object;

      await prisma.searchCache.upsert({
        where: { key },
        create: { key, products: payload, expiresAt },
        update: { products: payload, expiresAt },
      });
    } catch (cause) {
      console.warn("[cache] Arama önbelleği yazılamadı.", cause);
    }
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
