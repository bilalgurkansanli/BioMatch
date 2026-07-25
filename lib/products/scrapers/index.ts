import { amazonScraper } from "./amazon";
import { hepsiburadaScraper } from "./hepsiburada";
import { trendyolScraper } from "./trendyol";
import type { MarketplaceScraper, ScrapeResult } from "./types";

export type { ScrapedProduct, ScrapeResult } from "./types";

/** Kayıtlı tüm scraper'lar. Devre dışı olanlar da listede kalır (görünürlük). */
export const SCRAPERS: MarketplaceScraper[] = [
  hepsiburadaScraper,
  amazonScraper,
  trendyolScraper,
];

/** Scraping tamamen kapatılabilir — test ve CI ortamları için. */
export function isScrapingEnabled(): boolean {
  return process.env.ENABLE_SCRAPING !== "false";
}

// ---------------------------------------------------------------------------
// Devre kesici (circuit breaker)
// ---------------------------------------------------------------------------

/**
 * Üst üste başarısız olan bir pazaryeri geçici olarak atlanır.
 *
 * Neden gerekli: Amazon hız sınırına takıldığında her sorguda 4 sn bekleyip
 * 3 sn geri çekilme ile yeniden deniyor ve sonuçta yine başarısız oluyor.
 * Bu, sohbet yanıtına ~7 sn ekliyor — hiçbir kazanç olmadan. Devre açıkken
 * o pazaryeri hiç denenmez, kullanıcı diğerlerinin sonucunu hızlıca alır.
 */
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 10 * 60 * 1000; // 10 dakika

const globalForBreaker = globalThis as unknown as {
  biomatchBreaker?: Map<string, { failures: number; openUntil: number }>;
};

const breaker =
  globalForBreaker.biomatchBreaker ??
  new Map<string, { failures: number; openUntil: number }>();

if (process.env.NODE_ENV !== "production") {
  globalForBreaker.biomatchBreaker = breaker;
}

function isBreakerOpen(marketplace: string): boolean {
  const state = breaker.get(marketplace);

  // Kayıt yok ya da devre henüz açılmamış (yalnızca sayaç tutuluyor).
  // `openUntil === 0` kontrolü şart: aksi halde her çağrıda kayıt silinir,
  // başarısızlık sayacı sıfırlanır ve eşiğe hiç ulaşılamaz.
  if (!state || state.openUntil === 0) return false;

  if (Date.now() >= state.openUntil) {
    // Soğuma bitti: sayaç sıfırlanır, bir şans daha verilir.
    breaker.delete(marketplace);
    return false;
  }

  return true;
}

function recordFailure(marketplace: string): void {
  const state = breaker.get(marketplace) ?? { failures: 0, openUntil: 0 };
  state.failures += 1;

  if (state.failures >= BREAKER_THRESHOLD) {
    state.openUntil = Date.now() + BREAKER_COOLDOWN_MS;
    console.warn(
      `[scrape] ${marketplace} devresi açıldı — ${BREAKER_COOLDOWN_MS / 60000} dk atlanacak.`,
    );
  }

  breaker.set(marketplace, state);
}

function recordSuccess(marketplace: string): void {
  breaker.delete(marketplace);
}

/**
 * Tüm etkin pazaryerlerinde paralel arama yapar.
 *
 * Bir pazaryerinin başarısız olması diğerlerini etkilemez: sonuç dizisi her
 * pazaryeri için ya ürünleri ya da hata sebebini taşır. Çağıran kod eldeki
 * veriyle devam eder.
 */
export async function searchAllMarketplaces(
  query: string,
  signal: AbortSignal,
): Promise<ScrapeResult[]> {
  const active = SCRAPERS.filter(
    (scraper) => scraper.enabled && !isBreakerOpen(scraper.marketplace),
  );

  return Promise.all(
    active.map(async (scraper): Promise<ScrapeResult> => {
      const startedAt = Date.now();

      try {
        const products = await scraper.search(query, signal);

        // Sonuç dönmemesi de başarısızlıktır: 200 dönen ama ürün içermeyen
        // bot sayfaları böyle görünüyor.
        if (products.length === 0) {
          recordFailure(scraper.marketplace);
        } else {
          recordSuccess(scraper.marketplace);
        }

        return {
          marketplace: scraper.marketplace,
          products,
          durationMs: Date.now() - startedAt,
        };
      } catch (cause) {
        recordFailure(scraper.marketplace);

        return {
          marketplace: scraper.marketplace,
          products: [],
          error: cause instanceof Error ? cause.message : String(cause),
          durationMs: Date.now() - startedAt,
        };
      }
    }),
  );
}
