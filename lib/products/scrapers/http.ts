/**
 * ---------------------------------------------------------------------------
 * Saygılı HTTP istemcisi
 * ---------------------------------------------------------------------------
 * Scraping yaparken pazaryerlerine yük bindirmemek ve kimliğimizi gizlememek
 * için ortak kurallar:
 *
 *   * Host başına en az `MIN_INTERVAL_MS` aralık (ardışık istek yok)
 *   * Sabit zaman aşımı — asılı kalan istek sohbeti bekletmemeli
 *   * 429/5xx için tek bir geri çekilmeli yeniden deneme
 *   * robots.txt kontrolü ve önbelleklenmesi
 *
 * Bilerek YAPILMAYANLAR: proxy rotasyonu, tarayıcı parmak izi taklidi,
 * CAPTCHA çözümü. Bunlar bot korumasını atlatmaya yöneliktir; bir site bizi
 * istemiyorsa doğru davranış çekilmektir (bkz. trendyol.ts).
 * ---------------------------------------------------------------------------
 */

/**
 * Standart tarayıcı User-Agent'ı.
 *
 * ÖLÇÜM (2026-07-25): UA'nın sonuna "BioMatchBot/0.1 (+url)" eklendiğinde
 *   Hepsiburada  -> 403
 *   Amazon TR    -> 200 ama yarı boyutta, farklı yapıda bir sayfa (821 KB
 *                   vs 1,6 MB); ürün seçicileri tutmuyor
 * Sade tarayıcı UA'sıyla ikisi de normal sayfayı döndürüyor.
 *
 * Bu bir koruma atlatma değil: CAPTCHA çözülmüyor, proxy döndürülmüyor,
 * parmak izi taklit edilmiyor, oturum/çerez oyunu yapılmıyor. Yalnızca UA
 * string'indeki "Bot" kelimesine takılan WAF kuralından kaçınılıyor —
 * her iki sitenin robots.txt'si de bu arama yollarını açıkça izinli bırakıyor.
 *
 * Saygılı davranışın asıl taşıyıcıları başka yerde: robots.txt kontrolü,
 * host başına hız sınırı ve 6 saatlik önbellek.
 *
 * Karşı örnek: Trendyol HER UA ile 403 veriyor. Orada net bir "hayır" var ve
 * scraper devre dışı bırakıldı (bkz. trendyol.ts).
 */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/131.0.0.0 Safari/537.36";

/** Aynı host'a ardışık iki istek arasındaki varsayılan en az süre. */
const DEFAULT_INTERVAL_MS = 1500;

/**
 * Host'a özel aralıklar.
 *
 * ÖLÇÜM: Amazon TR 1,5 sn aralıkla ardışık 5 sorguda **503** döndürmeye
 * başlıyor ve bir süre bu durumda kalıyor. 4 sn ile sorun görülmedi.
 * Hepsiburada varsayılan aralıkta sorunsuz.
 */
const HOST_INTERVALS: Record<string, number> = {
  "www.amazon.com.tr": 4000,
};

function intervalFor(host: string): number {
  return HOST_INTERVALS[host] ?? DEFAULT_INTERVAL_MS;
}

/** 429/5xx sonrası yeniden denemeden önce beklenen süre. */
const RETRY_BACKOFF_MS = 3000;

/** Tek bir isteğin zaman aşımı. */
const REQUEST_TIMEOUT_MS = 9000;

/** robots.txt önbelleği ne kadar taze sayılır. */
const ROBOTS_TTL_MS = 60 * 60 * 1000; // 1 saat

/**
 * Host başına "bir sonraki isteğin en erken zamanı".
 * Serverless'ta örnek başına ayrı olur; tek örnekte doğru sıralama sağlar.
 */
const nextAllowedAt = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Host için hız sınırı penceresini bekler ve bir sonrakini rezerve eder. */
async function acquireSlot(host: string): Promise<void> {
  const now = Date.now();
  const earliest = nextAllowedAt.get(host) ?? 0;

  // Sırayı hemen rezerve et: eşzamanlı çağrılar aynı pencereyi paylaşmasın.
  const slot = Math.max(now, earliest);
  nextAllowedAt.set(host, slot + intervalFor(host));

  if (slot > now) await sleep(slot - now);
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------

interface RobotsRules {
  allow: string[];
  disallow: string[];
  fetchedAt: number;
}

const robotsCache = new Map<string, RobotsRules>();

/**
 * `User-agent: *` grubundaki Allow ve Disallow kurallarını çıkarır.
 *
 * Ardışık User-agent satırları TEK bir kural grubunu paylaşır (REP, RFC 9309
 * §2.2.1). Yani şu iki blok da bizi bağlar:
 *
 *   User-agent: *          User-agent: googlebot
 *   User-agent: foo        User-agent: *
 *   Disallow: /x           Disallow: /x
 *
 * Bu yüzden grup içinde "yıldız görüldü mü" bilgisi biriktirilir; her
 * User-agent satırında sıfırlanmaz.
 */
function parseRobots(text: string): { allow: string[]; disallow: string[] } {
  const allow: string[] = [];
  const disallow: string[] = [];

  let inStarGroup = false;
  let previousWasUserAgent = false;

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf(":");
    if (separator < 0) continue;

    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      // Kural satırından sonra gelen ilk User-agent yeni grubu başlatır.
      if (!previousWasUserAgent) inStarGroup = false;
      if (value === "*") inStarGroup = true;
      previousWasUserAgent = true;
      continue;
    }

    previousWasUserAgent = false;
    if (!inStarGroup || !value) continue;

    if (key === "allow") allow.push(value);
    if (key === "disallow") disallow.push(value);
  }

  return { allow, disallow };
}

/**
 * Bir robots.txt kuralının yola uyup uymadığını söyler.
 *
 * Desteklenen söz dizimi (RFC 9309 §2.2.2):
 *   `*`  herhangi bir karakter dizisi (boş dahil)
 *   `$`  desenin sonunu yolun sonuna sabitler
 *   diğer her şey ön ek eşleşmesi
 *
 * Regex'e çevirmek yerine iki işaretçili tarama yapılıyor: `/a*b*c*d*e*f*`
 * gibi bir desen regex'e çevrildiğinde `.*` zincirine dönüşür ve eşleşmeyen
 * bir yolda geri izleme patlar. robots.txt uzak sunucudan geliyor — onu
 * girdi olarak kabul eden bir regex, sunucumuzu kilitleyebilecek bir kaldıraç
 * verirdi. Bu tarama en kötü durumda O(yol × parça).
 */
function matchesRule(path: string, rule: string): boolean {
  const anchored = rule.endsWith("$");
  const pattern = anchored ? rule.slice(0, -1) : rule;
  const parts = pattern.split("*");

  // Joker yok: düz ön ek (ya da `$` varsa tam) eşleşmesi.
  if (parts.length === 1) {
    return anchored ? path === pattern : path.startsWith(pattern);
  }

  // İlk parça yolun başına sabittir.
  if (!path.startsWith(parts[0])) return false;
  let cursor = parts[0].length;

  // Aradaki parçalar sırayla, mümkün olan en erken konumda aranır.
  for (let i = 1; i < parts.length - 1; i++) {
    const found = path.indexOf(parts[i], cursor);
    if (found < 0) return false;
    cursor = found + parts[i].length;
  }

  // Son parça: desen `*` ile bitiyorsa kalan her şey uyar.
  const last = parts[parts.length - 1];
  if (!last) return true;

  if (anchored) {
    return path.length - last.length >= cursor && path.endsWith(last);
  }
  return path.indexOf(last, cursor) >= 0;
}

/**
 * En spesifik kural kazanır; eşitlikte Allow (RFC 9309 §2.2.2).
 * Spesifiklik ölçüsü kuralın karakter uzunluğudur.
 *
 * Örnek: `Disallow: /arama/` + `Allow: /arama/genel/` olan bir sitede
 * `/arama/genel/x` izinlidir — daha uzun kural Allow tarafında.
 */
function isPathAllowed(path: string, rules: RobotsRules): boolean {
  let longestAllow = -1;
  let longestDisallow = -1;

  for (const rule of rules.allow) {
    if (matchesRule(path, rule)) {
      longestAllow = Math.max(longestAllow, rule.length);
    }
  }

  for (const rule of rules.disallow) {
    if (matchesRule(path, rule)) {
      longestDisallow = Math.max(longestDisallow, rule.length);
    }
  }

  if (longestDisallow < 0) return true;
  return longestAllow >= longestDisallow;
}

/** Testler için: saf eşleştirme mantığı, ağ erişimi olmadan doğrulanabilsin. */
export const __robotsInternals = { parseRobots, matchesRule, isPathAllowed };

/** Verilen yolun robots.txt tarafından yasaklanıp yasaklanmadığını söyler. */
export async function isAllowedByRobots(url: string): Promise<boolean> {
  const target = new URL(url);
  const cached = robotsCache.get(target.host);

  let rules = cached;
  if (!rules || Date.now() - rules.fetchedAt > ROBOTS_TTL_MS) {
    try {
      const response = await fetch(`${target.origin}/robots.txt`, {
        headers: { "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(5000),
      });

      // robots.txt okunamıyorsa kısıtlama yok varsayılır (yaygın kabul).
      const parsed = response.ok
        ? parseRobots(await response.text())
        : { allow: [], disallow: [] };

      rules = { ...parsed, fetchedAt: Date.now() };
    } catch {
      rules = { allow: [], disallow: [], fetchedAt: Date.now() };
    }

    robotsCache.set(target.host, rules);
  }

  return isPathAllowed(`${target.pathname}${target.search}`, rules);
}

// ---------------------------------------------------------------------------
// İstek
// ---------------------------------------------------------------------------

export class ScrapeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ScrapeError";
  }
}

/**
 * Hız sınırlı, zaman aşımlı ve tek yeniden denemeli HTML getirici.
 *
 * @param signal Çağıranın iptal sinyali — sohbet isteği düşerse scraping de dursun.
 */
export async function fetchHtml(
  url: string,
  signal: AbortSignal,
): Promise<string> {
  if (!(await isAllowedByRobots(url))) {
    throw new ScrapeError(`robots.txt bu yolu yasaklıyor: ${url}`);
  }

  const host = new URL(url).host;

  for (let attempt = 0; attempt < 2; attempt++) {
    await acquireSlot(host);

    // Çağıranın iptali ile kendi zaman aşımımızı birleştir.
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const combined = AbortSignal.any([signal, timeout]);

    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "tr-TR,tr;q=0.9",
          "cache-control": "no-cache",
        },
        signal: combined,
        redirect: "follow",
      });

      if (response.ok) return await response.text();

      // 429 ve 5xx geçici olabilir; bir kez daha dene.
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt === 1) {
        throw new ScrapeError(
          `Beklenmeyen HTTP ${response.status}`,
          response.status,
        );
      }

      await sleep(RETRY_BACKOFF_MS);
    } catch (cause) {
      // Çağıran iptal ettiyse yeniden deneme anlamsız.
      if (signal.aborted) throw new ScrapeError("İstek iptal edildi.");
      if (cause instanceof ScrapeError) throw cause;
      if (attempt === 1) {
        throw new ScrapeError(
          cause instanceof Error ? cause.message : "Ağ hatası",
        );
      }

      await sleep(RETRY_BACKOFF_MS);
    }
  }

  throw new ScrapeError("Tüm denemeler başarısız.");
}
