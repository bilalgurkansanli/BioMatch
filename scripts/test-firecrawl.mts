/**
 * ---------------------------------------------------------------------------
 * İki aşamalı Firecrawl çekimi — ucuz yoklama, gerekirse stealth
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:firecrawl
 *
 * NEDEN TAKLİT `fetch`: bu dalın canlı sitelerle güvenilir biçimde
 * tetiklenmesi mümkün değil. Akakçe'nin bot koruması oran tabanlı — aynı sayfa
 * bir saat arayla hem 403 hem 200 dönebiliyor (ölçüldü 2026-07-30: sabah
 * SCRAPE_ALL_ENGINES_FAILED, öğleden sonra varsayılan proxy ile 200). Canlı
 * bağımlı bir test, kodun bozulduğunu değil sitenin o anki hâlini ölçerdi.
 *
 * SABİTLEDİĞİ DAVRANIŞ ve neden önemli olduğu:
 *
 *   1. Yoklama proxy'SİZ gider (1 kredi), stealth yalnızca gerekince (5 kredi).
 *      Ters kurulsaydı önbellekten dönen her yanıt da beş katına çıkardı.
 *   2. Hedef 404 verdiğinde TIRMANILMAZ: sayfa gerçekten yok, stealth aynı
 *      boşluğu beş katı fiyata öğrenirdi.
 *   3. Dar bütçede TIRMANILMAZ: yarıda kesilecek bir stealth çekimi krediyi
 *      sonuçsuz harcar.
 * ---------------------------------------------------------------------------
 */
process.env.FIRECRAWL_API_KEY = "fc-test-anahtari";
process.env.FIRECRAWL_API_KEY_2 = "";

interface Cagri {
  proxy?: string;
  maxAge?: number;
}

const cagrilar: Cagri[] = [];
let hata = 0;

function kontrol(etiket: string, kosul: boolean, ek = ""): void {
  if (!kosul) hata++;
  console.log(`${kosul ? "  GECTI " : "X KALDI"}  ${etiket}${ek ? ` — ${ek}` : ""}`);
}

function sahteFetch(senaryo: "stealth-basarili" | "ikisi-de-dusuk" | "hedef-404") {
  return async (_url: string | URL | Request, init?: RequestInit) => {
    const govde = JSON.parse(String(init?.body ?? "{}")) as Cagri;
    cagrilar.push({ proxy: govde.proxy, maxAge: govde.maxAge });

    const stealthMi = govde.proxy === "stealth";

    if (senaryo === "hedef-404") {
      return new Response(
        JSON.stringify({ success: true, data: { html: "<p>yok</p>", metadata: { statusCode: 404 } } }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (!stealthMi) {
      // Yoklama: ölçülen Akakçe arızasının birebir aynısı.
      return new Response(
        JSON.stringify({ success: false, code: "SCRAPE_TIMEOUT", error: "timeout" }),
        { status: 408, headers: { "content-type": "application/json" } },
      );
    }

    if (senaryo === "ikisi-de-dusuk") {
      return new Response(
        JSON.stringify({ success: false, code: "SCRAPE_ALL_ENGINES_FAILED", error: "blocked" }),
        { status: 500, headers: { "content-type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true, data: { html: "<html>STEALTH-ICERIK</html>", metadata: { statusCode: 200 } } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
}

const gercekFetch = globalThis.fetch;
const { firecrawlHtml } = await import("../lib/products/scrapers/firecrawl");

// --- 1. Yoklama düşer, stealth kurtarır -------------------------------------
console.log("\n=== 1) Yoklama düşüyor, stealth başarılı ===");
cagrilar.length = 0;
globalThis.fetch = sahteFetch("stealth-basarili") as typeof fetch;

try {
  const html = await firecrawlHtml("https://ornek.test/a", new AbortController().signal, 13_000);
  kontrol("stealth içeriği döndü", html.includes("STEALTH-ICERIK"));
} catch (cause) {
  kontrol("stealth içeriği döndü", false, String(cause));
}

kontrol("iki istek yapıldı", cagrilar.length === 2, `${cagrilar.length} istek`);
kontrol("1. istekte proxy YOK (ucuz yoklama)", cagrilar[0]?.proxy === undefined);
kontrol("1. istekte maxAge var (önbellek okunuyor)", typeof cagrilar[0]?.maxAge === "number");
kontrol("2. istek stealth", cagrilar[1]?.proxy === "stealth");

// --- 2. İkisi de düşerse hata yüzeye çıkar ----------------------------------
console.log("\n=== 2) İkisi de düşüyor ===");
cagrilar.length = 0;
globalThis.fetch = sahteFetch("ikisi-de-dusuk") as typeof fetch;

try {
  await firecrawlHtml("https://ornek.test/b", new AbortController().signal, 13_000);
  kontrol("hata fırlattı", false, "fırlatmadı");
} catch {
  kontrol("hata fırlattı", true);
}
kontrol("yine iki istek (tırmanma denendi)", cagrilar.length === 2, `${cagrilar.length} istek`);

// --- 3. Hedef 404: tırmanma YOK (kredi korunuyor) ---------------------------
console.log("\n=== 3) Hedef 404 — tırmanmamalı ===");
cagrilar.length = 0;
globalThis.fetch = sahteFetch("hedef-404") as typeof fetch;

try {
  await firecrawlHtml("https://ornek.test/c", new AbortController().signal, 13_000);
  kontrol("hata fırlattı", false, "fırlatmadı");
} catch {
  kontrol("hata fırlattı", true);
}
kontrol("TEK istek — 5 kredilik stealth harcanmadı", cagrilar.length === 1, `${cagrilar.length} istek`);

// --- 4. Dar bütçe: tırmanma YOK ---------------------------------------------
console.log("\n=== 4) Dar bütçe (5 sn) — tırmanmamalı ===");
cagrilar.length = 0;
globalThis.fetch = sahteFetch("stealth-basarili") as typeof fetch;

try {
  await firecrawlHtml("https://ornek.test/d", new AbortController().signal, 5_000);
} catch {
  /* beklenen */
}
kontrol("TEK istek — dar bütçede stealth denenmedi", cagrilar.length === 1, `${cagrilar.length} istek`);

globalThis.fetch = gercekFetch;

console.log(hata === 0 ? "\nTUMU GECTI" : `\n${hata} KONTROL KALDI`);
process.exit(hata === 0 ? 0 : 1);
