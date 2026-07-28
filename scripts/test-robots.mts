/**
 * ---------------------------------------------------------------------------
 * robots.txt eşleştirme testi
 * ---------------------------------------------------------------------------
 * İki bölüm:
 *   1. Çevrimdışı birim vakaları — RFC 9309 §2.2 söz dizimi (joker, `$`,
 *      Allow önceliği, gruplanmış User-agent satırları)
 *   2. Canlı doğrulama — gerçek pazaryerlerinin robots.txt'sine karşı, o an
 *      kullandığımız arama yollarının izinli olduğu
 *
 * Kullanım: npm run test:robots        (canlı bölüm için: LIVE=1)
 * ---------------------------------------------------------------------------
 */

import { __robotsInternals } from "../lib/products/scrapers/http";

const { parseRobots, matchesRule, isPathAllowed } = __robotsInternals;

let failures = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(58)} ${ok ? "" : `beklenen=${expected} gelen=${actual}`}`,
  );
}

// ---------------------------------------------------------------------------
// 1. Desen eşleştirme
// ---------------------------------------------------------------------------

console.log("\n=== Desen eşleştirme ===");

const PATTERNS: Array<[rule: string, path: string, expected: boolean]> = [
  // Ön ek — joker yok
  ["/arama", "/arama?q=mouse", true],
  ["/arama", "/aramalar", true], // ön ek eşleşmesi, bilinçli
  ["/arama", "/ara", false],

  // `*` joker — mevcut kodun kaçırdığı asıl vakalar
  ["/arama/*", "/arama/oyuncu-mouse/", true],
  ["/arama/*", "/arama/", true], // `*` boşu da eşler
  ["/arama/*", "/arama", false], // eğik çizgi zorunlu
  ["/*/search.html", "/tr/search.html?query=mouse", true],
  ["/*query=", "/tr/search.html?query=mouse", true],
  ["/*?q=", "/sr?q=mouse", true],
  ["/*?q=", "/sr?k=mouse", false],
  ["*sort=", "/liste?a=1&sort=fiyat", true],

  // Sondaki `$`
  ["/x$", "/x", true],
  ["/x$", "/xy", false],
  ["/*.pdf$", "/dosya/rapor.pdf", true],
  ["/*.pdf$", "/dosya/rapor.pdf?indir=1", false],

  // Sınır durumları
  ["*", "/herhangi/yol", true],
  ["/", "/", true],
  ["/a*b*c", "/axxbyyc", true],
  ["/a*b*c", "/axxcyyb", false],
];

for (const [rule, path, expected] of PATTERNS) {
  check(`"${rule}"  ~  "${path}"`, matchesRule(path, rule), expected);
}

// ---------------------------------------------------------------------------
// 2. Grup ayrıştırma
// ---------------------------------------------------------------------------

console.log("\n=== User-agent grup ayrıştırma ===");

// Ardışık User-agent satırları tek grubu paylaşır — yıldız hangi sırada
// gelirse gelsin kurallar bizi bağlar.
const starFirst = parseRobots("User-agent: *\nUser-agent: foo\nDisallow: /x");
check("yıldız önce gelirse kural alınır", starFirst.disallow.join(), "/x");

const starSecond = parseRobots("User-agent: foo\nUser-agent: *\nDisallow: /x");
check("yıldız sonra gelirse kural alınır", starSecond.disallow.join(), "/x");

// Kural satırından sonraki User-agent yeni grup başlatır.
const otherGroup = parseRobots(
  "User-agent: *\nDisallow: /a\nUser-agent: foo\nDisallow: /b",
);
check("başka bot grubu sızmaz", otherGroup.disallow.join(), "/a");

// Allow toplanıyor, boş değer ve yorum atlanıyor.
const mixed = parseRobots(
  "# yorum\nUser-agent: *\nAllow: /a/b\nDisallow: /a\nDisallow:\n",
);
check("Allow toplanır", mixed.allow.join(), "/a/b");
check("boş Disallow atlanır", mixed.disallow.join(), "/a");

// Değer içinde iki nokta olan satır bozulmamalı.
const withColon = parseRobots("User-agent: *\nDisallow: /r?url=http://x");
check("değerdeki ':' korunur", withColon.disallow.join(), "/r?url=http://x");

// ---------------------------------------------------------------------------
// 3. Allow / Disallow önceliği
// ---------------------------------------------------------------------------

console.log("\n=== En spesifik kural kazanır ===");

const rules = {
  allow: ["/arama/genel/"],
  disallow: ["/arama/"],
  fetchedAt: Date.now(),
};

check("uzun Allow kısa Disallow'u yener", isPathAllowed("/arama/genel/x", rules), true);
check("eşleşmeyen yol Disallow'da kalır", isPathAllowed("/arama/ozel/x", rules), false);
check("hiç kural eşleşmezse izinli", isPathAllowed("/baska", rules), true);

// Eşit uzunlukta çakışma: Allow kazanır.
check(
  "eşitlikte Allow kazanır",
  isPathAllowed("/x", { allow: ["/x"], disallow: ["/x"], fetchedAt: 0 }),
  true,
);

// ---------------------------------------------------------------------------
// 4. Canlı doğrulama — LIVE=1 ile
// ---------------------------------------------------------------------------

if (process.env.LIVE === "1") {
  console.log("\n=== Canlı robots.txt (LIVE=1) ===");

  const LIVE: Array<[name: string, origin: string, path: string, expected: boolean]> = [
    // Kullandığımız kaynaklar — izinli OLMALI, aksi halde scraper durmalı.
    ["hepsiburada", "https://www.hepsiburada.com", "/ara?q=oyuncu+mouse", true],
    ["amazon", "https://www.amazon.com.tr", "/s?k=oyuncu+mouse", true],
    // Aday olarak bakılıp elenenler — yasak OLMALI (regresyon koruması).
    ["vatanbilgisayar", "https://www.vatanbilgisayar.com", "/arama/oyuncu-mouse/", false],
    ["mediamarkt", "https://www.mediamarkt.com.tr", "/tr/search.html?query=x", false],
    ["trendyol", "https://www.trendyol.com", "/sr?q=oyuncu+mouse", false],
  ];

  for (const [name, origin, path, expected] of LIVE) {
    try {
      const response = await fetch(`${origin}/robots.txt`, {
        headers: { "user-agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(10_000),
      });
      const parsed = response.ok
        ? parseRobots(await response.text())
        : { allow: [], disallow: [] };

      const allowed = isPathAllowed(path, { ...parsed, fetchedAt: Date.now() });
      check(`${name} ${path}`, allowed, expected);
    } catch (cause) {
      failures++;
      console.log(`  ✗ ${name}: robots okunamadı — ${(cause as Error).message}`);
    }
  }
} else {
  console.log("\n(canlı bölüm atlandı — LIVE=1 ile çalıştırın)");
}

console.log(
  `\n${failures === 0 ? "TÜM TESTLER GEÇTİ" : `${failures} TEST BAŞARISIZ`}\n`,
);

process.exit(failures === 0 ? 0 : 1);
