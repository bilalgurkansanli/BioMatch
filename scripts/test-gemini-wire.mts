/**
 * ---------------------------------------------------------------------------
 * Gemini yolu — TEL TESTİ (anahtar gerekmez, kredi harcamaz)
 * ---------------------------------------------------------------------------
 * Kullanım: npm run test:gemini
 *
 * NEDEN VAR: yedek sağlayıcı yazıldığında elimizde Gemini anahtarı yoktu. Kod
 * derleniyordu ama HİÇ ÇALIŞTIRILMAMIŞTI — "yazdım" ile "çalışıyor" arasındaki
 * farkı kapatan hiçbir kanıt yoktu.
 *
 * Bu betik gerçek Gemini yerine YEREL bir sahte uç nokta koyuyor
 * (`GEMINI_ENDPOINT`) ve dört çağrıyı oradan geçiriyor. Doğruladığı şeyler:
 *
 *   • istek şekli — sistem talimatı, içerik, `responseMimeType`, düşünmenin
 *     kapatılması, anahtarın BAŞLIKTA gitmesi
 *   • şema dönüşümü — Gemini'nin kabul etmediği alanların (`$schema`,
 *     `additionalProperties`, `$ref`, `null` tipi) çıktıda BULUNMAMASI
 *   • yanıt ayrıştırma — dört çağrının da modelden gelen JSON'u işlemesi
 *
 * DOĞRULAMADIĞI ŞEY: Google'ın bu şemayı gerçekten kabul ettiği. Onu ancak
 * gerçek anahtarla `npm run test:llm` söyler. Yani bu betik "kodumuz doğru"
 * diyor, "sağlayıcı kabul ediyor" demiyor.
 * ---------------------------------------------------------------------------
 */

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { config } from "dotenv";
config({ path: ".env.local" });

// ---------------------------------------------------------------------------
// Sahte uç nokta
// ---------------------------------------------------------------------------

const problems: string[] = [];
let requestCount = 0;

function expect(condition: boolean, message: string): void {
  if (!condition) problems.push(message);
}

/** Gemini'nin kabul ETMEDİĞİ alanlar; şemada görünürlerse istek 400 alır. */
const FORBIDDEN = ["$schema", "additionalProperties", "$ref", "$defs", "const", "oneOf", "allOf"];

function auditSchema(node: unknown, path = "responseSchema"): void {
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    node.forEach((entry, index) => auditSchema(entry, `${path}[${index}]`));
    return;
  }

  for (const [key, value] of Object.entries(node)) {
    if (FORBIDDEN.includes(key)) {
      problems.push(`${path}: yasaklı alan "${key}"`);
    }

    if (key === "type" && value === "null") {
      problems.push(`${path}: "null" tipi — nullable olarak çevrilmeliydi`);
    }

    auditSchema(value, `${path}.${key}`);
  }
}

/**
 * Şemadan geçerli bir örnek üretir.
 *
 * Şemanın ALAN ADLARINI bilmiyor ve bilmemesi önemli: dört şema da bu tek
 * üreticiden geçiyor, yani biri değiştiğinde betiği güncellemek gerekmiyor.
 *
 * Boole değerleri `true`: plan şemasındaki `allowed` alanı `false` gelirse
 * kategori "yasaklı" sayılır ve test hiçbir şey doğrulamamış olur.
 */
function sample(schema: Record<string, unknown>): unknown {
  if (Array.isArray(schema.enum)) return schema.enum[0];

  switch (schema.type) {
    case "object": {
      const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
      const output: Record<string, unknown> = {};

      for (const [name, child] of Object.entries(properties)) {
        output[name] = sample(child);
      }

      return output;
    }

    case "array":
      return [sample((schema.items ?? {}) as Record<string, unknown>)];

    case "integer":
    case "number":
      return 1;

    case "boolean":
      return true;

    default:
      // Türkçe dışı harf İÇERMEYEN bir metin: `hasForeignLetters` süzgeci
      // yabancı alfabe gördüğünde cevabı atıyor (bkz. lib/chat/safety.ts).
      return "test";
  }
}

const server = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));

  request.on("end", () => {
    requestCount += 1;

    expect(
      request.headers["x-goog-api-key"] === "sahte-anahtar",
      "anahtar `x-goog-api-key` başlığında gitmiyor",
    );
    expect(
      String(request.url).includes(":generateContent"),
      `beklenmeyen yol: ${request.url}`,
    );

    const payload = JSON.parse(body);
    const generation = payload.generationConfig ?? {};

    expect(
      typeof payload.systemInstruction?.parts?.[0]?.text === "string" &&
        payload.systemInstruction.parts[0].text.length > 0,
      "sistem talimatı boş",
    );
    expect(payload.contents?.[0]?.role === "user", "kullanıcı içeriği yok");
    expect(
      typeof payload.contents?.[0]?.parts?.[0]?.text === "string",
      "kullanıcı metni yok",
    );
    expect(
      generation.responseMimeType === "application/json",
      "responseMimeType eksik — şema sessizce yok sayılırdı",
    );
    expect(Boolean(generation.responseSchema), "responseSchema eksik");
    expect(
      generation.thinkingConfig?.thinkingBudget === 0,
      "düşünme kapatılmamış — jeton bütçesi şemayı yarıda kesebilir",
    );
    expect(generation.temperature === 0, "sıcaklık 0 değil");

    auditSchema(generation.responseSchema);

    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify(sample(generation.responseSchema)) }] },
          },
        ],
      }),
    );
  });
});

await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;

// ---------------------------------------------------------------------------
// Sağlayıcıyı sahte uç noktaya yönlendir
// ---------------------------------------------------------------------------
// Modüller ortam değişkenlerini YÜKLENİRKEN okuyor (bkz. models.ts), bu yüzden
// atamalar içe aktarmadan ÖNCE yapılmak zorunda.

process.env.LLM_PROVIDER = "gemini";
process.env.GEMINI_API_KEY = "sahte-anahtar";
process.env.GEMINI_ENDPOINT = `http://127.0.0.1:${port}`;

const { activeProvider } = await import("../lib/chat/provider");
const { understand } = await import("../lib/chat/understand");
const { buildCategoryPlan } = await import("../lib/chat/plan");
const { answerProductQuestion } = await import("../lib/chat/answer");
const { selectProducts } = await import("../lib/chat/select");

console.log(`Sağlayıcı: ${activeProvider()}  Uç nokta: 127.0.0.1:${port}\n`);

let failures = 0;

async function check(label: string, run: () => Promise<{ ok: boolean; detail: string }>) {
  try {
    const { ok, detail } = await run();
    if (!ok) failures += 1;
    console.log(`  ${ok ? "✓" : "✗"} ${label.padEnd(24)} ${detail}`);
  } catch (cause) {
    failures += 1;
    console.log(
      `  ✗ ${label.padEnd(24)} HATA: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
}

await check("understand", async () => {
  const result = await understand("kablosuz mouse arıyorum", null);
  return { ok: result.source === "llm", detail: `source=${result.source}` };
});

await check("buildCategoryPlan", async () => {
  const { plan, disallowed } = await buildCategoryPlan("kablosuz kulaklık", {
    ignoreCache: true,
  });
  return {
    ok: plan?.source === "llm",
    detail: `source=${plan?.source ?? "-"} disallowed=${disallowed}`,
  };
});

await check("answerProductQuestion", async () => {
  const text = await answerProductQuestion("fark nedir", null, null, [], null, []);
  return { ok: typeof text === "string", detail: text ? `"${text}"` : "null" };
});

await check("selectProducts", async () => {
  const result = await selectProducts({
    categoryLabel: "mouse",
    preferences: [],
    budgetMin: null,
    budgetMax: null,
    candidates: [
      { id: "a", name: "Bir mouse", brand: "A", price: 100 },
      { id: "b", name: "Başka mouse", brand: "B", price: 200 },
    ],
    min: 1,
    max: 2,
  });
  return { ok: result.source === "llm", detail: `source=${result.source} seçim=[${result.ids}]` };
});

server.close();

console.log(`\nSahte uç noktaya ulaşan istek: ${requestCount}`);

if (problems.length > 0) {
  console.log("\nİstek/şema sorunları:");
  for (const problem of problems) console.log(`  ✗ ${problem}`);
}

const ok = failures === 0 && problems.length === 0 && requestCount >= 4;

console.log(
  ok
    ? "\nGemini yolu tel seviyesinde çalışıyor. Gerçek anahtarla doğrulama: npm run test:llm"
    : "\nGemini yolunda sorun var — yukarıya bakın.",
);

process.exit(ok ? 0 : 1);
