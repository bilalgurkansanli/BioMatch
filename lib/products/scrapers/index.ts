import { akakceScraper } from "./akakce";
import { amazonScraper } from "./amazon";
import { isFirecrawlAvailable } from "./firecrawl";
import { hepsiburadaScraper } from "./hepsiburada";
import { mediamarktScraper } from "./mediamarkt";
import { trendyolScraper } from "./trendyol";
import type { MarketplaceScraper, ScrapeResult } from "./types";

export type { ScrapedProduct, ScrapeResult } from "./types";

/**
 * Tek tek pazaryerlerini okuyan scraper'lar.
 *
 * Akakçe çalışırken bunlar KULLANILMAZ (bkz. `selectScrapers`) ama silinmezler:
 * Firecrawl kotası ay ortasında biterse uygulamanın ürün gösterebilmesinin tek
 * yolu bunlar. Yedek yolu silmek, kotanın bittiği gün uygulamayı da bitirir.
 */
const MARKETPLACE_SCRAPERS: MarketplaceScraper[] = [
  hepsiburadaScraper,
  mediamarktScraper,
  amazonScraper,
  trendyolScraper,
];

/** Kayıtlı tüm scraper'lar. Devre dışı olanlar da listede kalır (görünürlük). */
export const SCRAPERS: MarketplaceScraper[] = [
  akakceScraper,
  ...MARKETPLACE_SCRAPERS,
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

// ---------------------------------------------------------------------------
// Kaynak seçimi
// ---------------------------------------------------------------------------

/**
 * Bu turda hangi kaynaklar kullanılacak?
 *
 * Akakçe ile diğerleri BİRLİKTE çalıştırılmaz, sırayla denenir. Sebep kredi:
 * Akakçe zaten aynı ürünü satan tüm mağazaların en ucuzunu veriyor, yanına
 * dört pazaryeri daha koymak aynı bilgiyi ikinci kez toplamak olurdu — üstelik
 * her turu dört ek isteğin en yavaşı kadar uzatarak.
 *
 * Yedeğe düşme üç durumda olur ve üçü de otomatiktir:
 *   - Firecrawl anahtarı tanımlı değil
 *   - Firecrawl kotası bitti (402 sonrası kilit — bkz. firecrawl.ts)
 *   - Akakçe üst üste sonuç döndürmedi (devre kesici)
 */
export function activeScrapers(): MarketplaceScraper[] {
  if (
    akakceScraper.enabled &&
    isFirecrawlAvailable() &&
    !isBreakerOpen(akakceScraper.marketplace)
  ) {
    return [akakceScraper];
  }

  return MARKETPLACE_SCRAPERS.filter(
    (scraper) => scraper.enabled && !isBreakerOpen(scraper.marketplace),
  );
}

/**
 * Seçili kaynaklarda paralel arama yapar.
 *
 * Bir kaynağın başarısız olması diğerlerini etkilemez: sonuç dizisi her kaynak
 * için ya ürünleri ya da hata sebebini taşır. Çağıran kod eldeki veriyle
 * devam eder.
 */
export async function searchAllMarketplaces(
  query: string,
  signal: AbortSignal,
  page = 1,
): Promise<ScrapeResult[]> {
  const active = activeScrapers();

  return Promise.all(
    active.map(async (scraper): Promise<ScrapeResult> => {
      const startedAt = Date.now();

      try {
        const products = await scraper.search(query, signal, page);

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
