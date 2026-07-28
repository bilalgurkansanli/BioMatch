import { ScrapeError } from "./http";

/**
 * ---------------------------------------------------------------------------
 * Firecrawl istemcisi
 * ---------------------------------------------------------------------------
 * Neden araya bir servis giriyor? Akakçe kendi user-agent'ımızla açılmıyor:
 * ölçülen yanıt HTTP 403 (2026-07-28). Diğer scraper'ların kullandığı
 * `fetchHtml` bu kaynakta çalışmaz. Firecrawl sayfayı kendi altyapısında
 * render edip bize HTML olarak verir.
 *
 * KREDİ — bu dosyanın asıl konusu.
 * Her istek 1 kredi, plan 1000 kredi/ay. İki koruma var:
 *
 *   1. `maxAge`: Firecrawl'un kendi önbelleği. Sayfa bu yaştan gençse istek
 *      hedef siteye hiç gitmez ve kredinin küçük bir kısmı harcanır. Süre,
 *      uygulamanın kendi önbelleğiyle (`PRODUCT_CACHE_TTL_MS` —
 *      lib/products/cache.ts) BİLEREK aynı tutulur: iki katman farklı tazelik
 *      vaat ederse kullanıcı aynı ürün için iki farklı fiyat görür.
 *
 *   2. Kota kilidi: kredisi bitmiş bir hesaba istek atmaya devam etmek her
 *      turda boşuna gecikme demek. 402 görüldüğünde kilit kapanır ve
 *      `index.ts` eski pazaryeri scraper'larına düşer.
 *
 * Kilit neden devre kesiciden (bkz. index.ts) ayrı? Devre kesici "bu KAYNAK
 * bozuk" der ve diğer kaynakları denemeye devam eder. Burada sorun kaynak
 * değil BİZİM HESABIMIZ; Firecrawl üzerinden gidecek her kaynak aynı anda
 * çalışmaz hâle gelir. İki durumun aynı sayaçla yönetilmesi, kota bittiğinde
 * yalnızca Akakçe'yi değil ileride eklenecek tüm Firecrawl kaynaklarını tek
 * tek üç kez denetirdi.
 * ---------------------------------------------------------------------------
 */

const API_URL = "https://api.firecrawl.dev/v2/scrape";

/** Firecrawl önbelleğinden kabul edilen en büyük sayfa yaşı. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 saat — PRODUCT_CACHE_TTL_MS ile aynı

/**
 * Firecrawl'un sayfa üzerinde çalışabileceği süre.
 *
 * Bizim beklediğimiz süreden (çağıranın verdiği `timeoutMs`) bilinçli olarak
 * uzun — gerekçesi istek gövdesindeki `timeout` alanının başında.
 */
const SERVER_TIMEOUT_MS = 25_000;

/**
 * Kredi bittiğinde (402) o ANAHTARIN kilit süresi.
 *
 * Uzun, çünkü kredi ay sonundan önce gelmez. Kısa tutmak, bitmiş bir hesaba
 * her turda tekrar istek attırıp gecikme üretirdi.
 */
const QUOTA_LOCK_MS = 6 * 60 * 60 * 1000;

/**
 * Hız sınırında (429) beklenen süre.
 *
 * Kotadan ÇOK daha kısa: hız sınırı saniyeler içinde kendiliğinden açılır,
 * kredi ise ay sonuna kadar gelmez. İkisine aynı süreyi vermek, geçici bir
 * yavaşlama yüzünden hesabı saatlerce kapatırdı.
 */
const RATE_LIMIT_LOCK_MS = 60 * 1000;

/** Aranan en fazla numaralı anahtar: FIRECRAWL_API_KEY_2 … _10 */
const MAX_NUMBERED_KEYS = 10;

/**
 * Anahtar başına kilit bitiş zamanı. Anahtarın KENDİSİ değil, sıradaki indeksi
 * saklanır — sır loglara ya da hata ayıklama dökümlerine sızmasın.
 */
const globalForFirecrawl = globalThis as unknown as {
  biomatchFirecrawlLocks?: Map<number, number>;
};

const keyLocks =
  globalForFirecrawl.biomatchFirecrawlLocks ?? new Map<number, number>();

if (process.env.NODE_ENV !== "production") {
  globalForFirecrawl.biomatchFirecrawlLocks = keyLocks;
}

/**
 * Tanımlı tüm anahtarlar, sırayla.
 *
 * `FIRECRAWL_API_KEY` birincil; `FIRECRAWL_API_KEY_2`, `_3` … yedekler.
 * Numaralı değişkenler ARADA BOŞLUK OLSA DA taranır — biri silinince
 * sonrakilerin sessizce görünmez olması, teşhisi zor bir hataya dönerdi.
 *
 * Her okumada yeniden hesaplanır (önbelleklenmez): serverless'ta ortam
 * değişkenleri örnek başına gelir ve bir kez yakalanan liste yanıltıcı olur.
 */
function readKeys(): string[] {
  const keys: string[] = [];

  const primary = process.env.FIRECRAWL_API_KEY?.trim();
  if (primary) keys.push(primary);

  for (let index = 2; index <= MAX_NUMBERED_KEYS; index++) {
    const key = process.env[`FIRECRAWL_API_KEY_${index}`]?.trim();
    if (key && !keys.includes(key)) keys.push(key);
  }

  return keys;
}

function isLocked(index: number): boolean {
  return Date.now() < (keyLocks.get(index) ?? 0);
}

/** En az bir anahtar tanımlı mı? Değilse Firecrawl kaynakları kaydedilmez. */
export function isFirecrawlConfigured(): boolean {
  return readKeys().length > 0;
}

/**
 * Kullanılabilir (kilitsiz) anahtar var mı?
 *
 * `index.ts` buna bakarak Akakçe'yi mi yoksa eski pazaryeri scraper'larını mı
 * çalıştıracağına karar veriyor. Yani yedeğe düşüş ancak TÜM anahtarlar
 * tükendiğinde olur — tek bir hesabın bitmesi kaynağı kapatmaz.
 */
export function isFirecrawlAvailable(): boolean {
  return readKeys().some((_key, index) => !isLocked(index));
}

function lockKey(index: number, durationMs: number, reason: string): void {
  keyLocks.set(index, Date.now() + durationMs);

  const remaining = readKeys().filter(
    (_key, other) => !isLocked(other),
  ).length;

  console.warn(
    `[firecrawl] ${index + 1}. anahtar ${Math.round(durationMs / 60000)} dk ` +
      `kilitlendi — ${reason}. Kalan kullanılabilir anahtar: ${remaining}.`,
  );
}

/**
 * Sayfayı Firecrawl üzerinden çeker ve HTML'ini döndürür.
 *
 * @param signal    Çağıranın iptal sinyali — sohbet isteği düşerse burası da dursun.
 * @param timeoutMs Bu isteğe tanınan süre.
 */
export async function firecrawlHtml(
  url: string,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<string> {
  const keys = readKeys();
  if (keys.length === 0) {
    throw new ScrapeError("FIRECRAWL_API_KEY tanımlı değil.");
  }

  const combined = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let lastError: ScrapeError | null = null;

  /**
   * Anahtarlar SIRAYLA denenir; kredisi biten anahtar kilitlenip bir
   * sonrakine geçilir — aynı istek içinde, kullanıcı beklemeden.
   *
   * Bunun ucuz olmasının sebebi: 402 ve 429 yanıtları hemen döner (kazıma
   * yapılmaz), yani bir anahtarı elemek milisaniyeler sürer. Zaman aşımı
   * bütçesi `combined` üzerinden PAYLAŞILIR, her anahtara yeniden verilmez.
   */
  for (const [index, apiKey] of keys.entries()) {
    if (isLocked(index)) continue;

    const result = await attempt(apiKey, index, url, combined, timeoutMs);

    if (result.type === "ok") return result.html;

    lastError = result.error;

    // Yalnızca hesaba özgü sorunlarda sıradaki anahtara geçilir.
    if (!result.tryNextKey) throw result.error;
  }

  throw (
    lastError ??
    new ScrapeError("Firecrawl: kullanılabilir anahtar kalmadı.", 402)
  );
}

type AttemptResult =
  | { type: "ok"; html: string }
  | { type: "fail"; error: ScrapeError; tryNextKey: boolean };

/** Tek bir anahtarla tek bir deneme. */
async function attempt(
  apiKey: string,
  index: number,
  url: string,
  combined: AbortSignal,
  timeoutMs: number,
): Promise<AttemptResult> {
  let response: Response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        url,
        formats: ["html"],
        /**
         * Aradığımız veri sayfanın ana içeriğinde DEĞİL, `<astro-island>`
         * etiketinin `props` niteliğinde (bkz. akakce.ts). Ana içerik
         * ayıklaması o etiketi eleyebilir.
         */
        onlyMainContent: false,
        maxAge: MAX_AGE_MS,
        /**
         * Firecrawl'un çalışma süresi BİZİM bekleme süremizden bağımsız ve
         * ondan uzun tutulur. İlk bakışta ters görünüyor; sebebi şu:
         *
         * İsteği iptal etsek de kredi zaten harcanmış oluyor — iş sunucu
         * tarafında başlamış durumda. Firecrawl'a da "sen de bırak" dersek o
         * krediden HİÇBİR ŞEY alamayız. Bırakırsak iş tamamlanır ve sonuç
         * Firecrawl'un `maxAge` önbelleğine düşer; bizim yeniden denememiz
         * saniyeler içinde o önbellekten döner.
         *
         * Yani buradaki fazlalık, vazgeçtiğimiz isteğin boşa gitmemesini
         * sağlıyor (bkz. akakce.ts — iki denemeli çekim).
         */
        timeout: SERVER_TIMEOUT_MS,
      }),
      signal: combined,
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === "TimeoutError";

    /**
     * Zaman aşımı ve ağ hatası ANAHTARLA İLGİLİ DEĞİL — sayfa yavaş ya da
     * bağlantı koptu. Sıradaki anahtarı denemek aynı duvara toslamak olur ve
     * kalan bütçeyi yer.
     */
    return {
      type: "fail",
      tryNextKey: false,
      error: new ScrapeError(
        timedOut
          ? `Firecrawl zaman aşımı (${timeoutMs} ms).`
          : `Firecrawl'a ulaşılamadı: ${cause instanceof Error ? cause.message : String(cause)}`,
      ),
    };
  }

  // 402 ve 429 HESABA özgü: sıradaki anahtar bunları yaşamayabilir.
  if (response.status === 402) {
    lockKey(index, QUOTA_LOCK_MS, "kredi bitti (HTTP 402)");
    return {
      type: "fail",
      tryNextKey: true,
      error: new ScrapeError("Firecrawl kredisi bitti.", 402),
    };
  }

  if (response.status === 429) {
    lockKey(index, RATE_LIMIT_LOCK_MS, "hız sınırı (HTTP 429)");
    return {
      type: "fail",
      tryNextKey: true,
      error: new ScrapeError("Firecrawl hız sınırı.", 429),
    };
  }

  /**
   * 401/403 de hesaba özgü: anahtar geçersiz ya da iptal edilmiş. Uzun
   * kilitlenir — geçersiz bir anahtar kendiliğinden geçerli olmaz.
   */
  if (response.status === 401 || response.status === 403) {
    lockKey(index, QUOTA_LOCK_MS, `anahtar reddedildi (HTTP ${response.status})`);
    return {
      type: "fail",
      tryNextKey: true,
      error: new ScrapeError(
        `Firecrawl anahtarı reddedildi (HTTP ${response.status}).`,
        response.status,
      ),
    };
  }

  if (!response.ok) {
    return {
      type: "fail",
      tryNextKey: false,
      error: new ScrapeError(`Firecrawl HTTP ${response.status}.`, response.status),
    };
  }

  const payload = (await response.json()) as {
    success?: boolean;
    error?: string;
    data?: { html?: string; metadata?: { statusCode?: number } };
  };

  /**
   * Firecrawl 200 dönerken hedef sitenin 4xx/5xx verdiği durum ayrı ele
   * alınır: `success` true'dur ama elimizdeki HTML bir hata sayfasıdır.
   * Sessizce ayrıştırmaya çalışmak "0 ürün bulundu" gibi görünür ve devre
   * kesiciyi yanlış sebeple açardı.
   */
  const targetStatus = payload.data?.metadata?.statusCode;
  if (targetStatus !== undefined && targetStatus >= 400) {
    return {
      type: "fail",
      tryNextKey: false,
      error: new ScrapeError(`Kaynak sayfa HTTP ${targetStatus}.`, targetStatus),
    };
  }

  if (!payload.success || !payload.data?.html) {
    return {
      type: "fail",
      tryNextKey: false,
      error: new ScrapeError(
        `Firecrawl yanıtı boş: ${payload.error ?? "sebep belirtilmedi"}`,
      ),
    };
  }

  return { type: "ok", html: payload.data.html };
}

/**
 * Her anahtarın kalan kredisi — yalnızca teşhis ve test scriptleri için.
 * Kredi harcamaz.
 */
export async function firecrawlCredits(): Promise<
  { index: number; remaining: number; plan: number; locked: boolean }[]
> {
  const keys = readKeys();

  return Promise.all(
    keys.map(async (apiKey, index) => {
      const locked = isLocked(index);

      try {
        const response = await fetch(
          "https://api.firecrawl.dev/v2/team/credit-usage",
          { headers: { authorization: `Bearer ${apiKey}` } },
        );

        if (!response.ok) {
          return { index, remaining: 0, plan: 0, locked };
        }

        const payload = (await response.json()) as {
          data?: { remainingCredits?: number; planCredits?: number };
        };

        return {
          index,
          remaining: payload.data?.remainingCredits ?? 0,
          plan: payload.data?.planCredits ?? 0,
          locked,
        };
      } catch {
        return { index, remaining: 0, plan: 0, locked };
      }
    }),
  );
}
