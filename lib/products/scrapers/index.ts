import { akakceScraper } from "./akakce";
import { amazonScraper } from "./amazon";
import { isFirecrawlAvailable } from "./firecrawl";
import { hepsiburadaScraper } from "./hepsiburada";
import { mediamarktScraper } from "./mediamarkt";
import { trendyolScraper } from "./trendyol";
import type { MarketplaceScraper, ScrapeResult } from "./types";

export type { ScrapedProduct, ScrapeResult } from "./types";

/**
 * ---------------------------------------------------------------------------
 * YEDEK KAYNAKLAR — yalnızca Akakçe/Firecrawl düştüğünde
 * ---------------------------------------------------------------------------
 * Akakçe çalışırken bunlar HİÇ ÇAĞRILMAZ (bkz. `activeScrapers`) ama
 * silinmezler: Firecrawl kotası ay ortasında biterse ya da kaynak bot
 * korumasına takılırsa uygulamanın ürün gösterebilmesinin tek yolu bunlar.
 * Yedek yolu silmek, kotanın bittiği gün uygulamayı da bitirir.
 *
 * LİSTE İKİYE İNDİ (2026-07-30, kullanıcı kararı): Hepsiburada ve Amazon TR.
 * Üçü de ölçüldü ve üçü de çalışıyordu — MediaMarkt 24 ürün döndürüyor — ama
 * yedeğin işi kapsamı ÇOĞALTMAK değil, kaynak düştüğünde ekranı boş
 * bırakmamak. Her ek kaynak, yedeğe düşülen turu kendi en yavaş isteği kadar
 * uzatıyor (ölçüm: Hepsiburada 2,9 sn, Amazon 5,3 sn, MediaMarkt 3,2 sn —
 * paralel gittikleri için tur en yavaşı kadar sürüyor).
 *
 * MediaMarkt'ın seçilmemesinin ayrı bir sebebi de var: yalnızca elektronik
 * satıyor, yani kategorilerin çoğunda zaten boş dönüyor. Trendyol devre dışı
 * (bkz. trendyol.ts — arama sayfası her UA ile 403).
 *
 * İkisi de KAYITLI kalıyor (`SCRAPERS`): koda dokunmadan geri açılabilsinler
 * ve teşhis betiklerinde görünsünler.
 */
const FALLBACK_SCRAPERS: MarketplaceScraper[] = [
  hepsiburadaScraper,
  amazonScraper,
];

/**
 * Kayıtlı TÜM scraper'lar — yedek kümesinde olmayanlar da dahil.
 *
 * Liste `FALLBACK_SCRAPERS`ten AYRI tutuluyor: biri "bu kod var mı" sorusunun
 * cevabı (teşhis, test), diğeri "bu tur kim çalışacak" sorusunun. İkisi tek
 * listeye indirilseydi, yedek kümesinden çıkarılan bir kaynak sessizce
 * görünmez olurdu ve neden çalışmadığını arayan kişi onu hiçbir yerde bulamazdı.
 */
export const SCRAPERS: MarketplaceScraper[] = [
  akakceScraper,
  ...FALLBACK_SCRAPERS,
  mediamarktScraper,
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

// ---------------------------------------------------------------------------
// Kaynak seçimi
// ---------------------------------------------------------------------------

/**
 * Bu turda hangi kaynaklar kullanılacak?
 *
 * ---------------------------------------------------------------------------
 * AKAKÇE ÖNCELİKLİ — YEDEKLER ONUNLA BİRLİKTE ÇALIŞMAZ
 * ---------------------------------------------------------------------------
 * Akakçe (Firecrawl üzerinden) çalışıyorsa dönen liste YALNIZCA onu içerir;
 * Hepsiburada ve Amazon o turda hiç çağrılmaz. İkisi ancak Akakçe yolu
 * kapandığında devreye girer.
 *
 * Neden birlikte çalıştırılmıyor: Akakçe zaten aynı ürünü satan tüm mağazaların
 * en ucuzunu veriyor. Yanına iki pazaryeri daha koymak aynı bilgiyi ikinci kez
 * toplamak olurdu — üstelik her turu o iki isteğin en yavaşı kadar uzatarak
 * (ölçüm 2026-07-30: Hepsiburada 2,9 sn, Amazon 5,3 sn) ve tekilleştirme
 * katmanına gereksiz iş yükleyerek.
 *
 * ---------------------------------------------------------------------------
 * YEDEĞE DÜŞME — üçü de otomatik, hiçbiri elle açılmıyor
 * ---------------------------------------------------------------------------
 *   1. Firecrawl anahtarı tanımlı değil        -> `isFirecrawlAvailable()`
 *   2. Firecrawl kotası bitti / anahtar kilitli -> aynı kontrol
 *      (402/429/401 sonrası kilit — bkz. firecrawl.ts)
 *   3. Akakçe üst üste 3 tur sonuç döndürmedi   -> devre kesici
 *
 * Üçüncüsü, kaynağın bot korumasına takıldığı durumu da kapsıyor: Firecrawl
 * anahtarı sağlam ve kredisi yerinde olabilir ama sayfa açılmıyorsa sonuç yine
 * boş döner ve devre üç turda açılır.
 *
 * Devre kesici geri KAPANDIĞINDA (10 dk) Akakçe kendiliğinden birinci sıraya
 * dönüyor; yedekte kalıcı olarak takılı kalınmıyor.
 */
export function activeScrapers(): MarketplaceScraper[] {
  if (
    akakceScraper.enabled &&
    isFirecrawlAvailable() &&
    !isBreakerOpen(akakceScraper.marketplace)
  ) {
    return [akakceScraper];
  }

  return FALLBACK_SCRAPERS.filter(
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
