import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

import { cachedSystem } from "./llm-error";
import {
  CHAT_MODEL,
  GEMINI_ENDPOINT,
  GEMINI_MODEL,
  anthropicClient,
} from "./models";

/**
 * ---------------------------------------------------------------------------
 * Model sağlayıcısı — Claude ya da Gemini
 * ---------------------------------------------------------------------------
 * Sohbetin dört LLM çağrısı (anlama, plan, cevap, seçim) artık sağlayıcıyı
 * BİLMİYOR. Hepsi `callModel` çağırıyor; hangi tarafa gideceğine bu dosya karar
 * veriyor.
 *
 * AMAÇ TEK BİR HAREKET: trafik büyüyüp Claude maliyeti ağırlaşırsa ortama
 * `GEMINI_API_KEY` yazılır ve sistem olduğu gibi Gemini üzerinden yürür. Ne
 * çağrı yerleri, ne şemalar, ne yedek yollar değişir.
 *
 * ---------------------------------------------------------------------------
 * SEÇİM KURALI
 * ---------------------------------------------------------------------------
 *   LLM_PROVIDER varsa       -> o kullanılır (açık niyet her şeyin üstünde)
 *   yoksa GEMINI_API_KEY     -> gemini
 *   yoksa ANTHROPIC_API_KEY  -> anthropic
 *   hiçbiri yoksa            -> null (çağıranlar kural tabanlı yedeğe düşer)
 *
 * Gemini anahtarının Claude'un ÖNÜNE geçmesi bilinçli: geçişi yapan kişi
 * "anahtarı girdim ama hâlâ eski sağlayıcıdan gidiyor" diye bir sürprizle
 * karşılaşmamalı. Ters sırada, anahtarı yazmak hiçbir şey yapmazdı ve
 * `LLM_PROVIDER`ı da bilmek gerekirdi.
 *
 * Yanlışlıkla geçişin bedeli sınırlı ve GÖRÜNÜR: sağlayıcı ilk çağrıda loga
 * yazılıyor.
 *
 * ---------------------------------------------------------------------------
 * NEDEN GEMINI İÇİN SDK YOK
 * ---------------------------------------------------------------------------
 * Gemini tarafı düz `fetch` ile konuşuyor. Sebep: bu yol yalnızca ihtiyaç
 * duyulursa açılacak bir YEDEK. Hiç kullanılmayabilecek bir sağlayıcı için
 * paket bağımlılığı eklemek, her kuruluma ve her derlemeye kalıcı bir yük
 * bindirmek olurdu. İhtiyacımız olan üç şey (yapılandırılmış çıktı, süre
 * sınırı, tek yeniden deneme) REST üzerinden de karşılanıyor.
 *
 * Bedeli: şema dönüşümünü kendimiz yapıyoruz (bkz. `toGeminiSchema`).
 * ---------------------------------------------------------------------------
 */

export type LlmProvider = "anthropic" | "gemini";

/**
 * Hangi sağlayıcı etkin? Anahtar yoksa `null` — çağıran taraf kural tabanlı
 * yedeğine düşer ve sohbet çalışmaya devam eder.
 */
export function activeProvider(): LlmProvider | null {
  const explicit = process.env.LLM_PROVIDER?.trim().toLowerCase();

  if (explicit === "gemini") {
    return process.env.GEMINI_API_KEY ? "gemini" : null;
  }

  if (explicit === "anthropic") {
    return process.env.ANTHROPIC_API_KEY ? "anthropic" : null;
  }

  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";

  return null;
}

/**
 * LLM kullanılabilir mi?
 *
 * Çağrı yerlerindeki `process.env.ANTHROPIC_API_KEY` kontrollerinin yerini
 * alıyor. O kontroller sağlayıcı adını biliyordu, yani Gemini'ye geçildiğinde
 * hepsi birden yanlış cevap verip sistemi kural tabanlı yedeğe düşürürdü —
 * "hiçbir şey değişmez" sözünü bozan tam olarak bu olurdu.
 */
export function isLlmConfigured(): boolean {
  return activeProvider() !== null;
}

/** Etkin sağlayıcının model adı — loglar ve teşhis için. */
export function activeModel(): string {
  return activeProvider() === "gemini" ? GEMINI_MODEL : CHAT_MODEL;
}

export interface ModelCall<T> {
  /** Yanıtın uyması gereken şema. İki sağlayıcıda da zorlanır. */
  schema: z.ZodType<T>;
  system: string;
  /** Tek bir kullanıcı mesajı; çağıranlar metni kendileri kuruyor. */
  user: string;
  maxTokens: number;
  timeoutMs: number;
  /** SDK'nın kendi tekrar denemesi; varsayılan 0 (bkz. models.ts). */
  maxRetries?: number;
  /**
   * Sistem promptu önbelleklenebilir bir blok olarak gönderilsin mi?
   *
   * YALNIZCA Anthropic tarafında etkili. Gemini'nin örtük önbelleği kendi
   * kararıyla çalışıyor ve istekte bir işaret beklemiyor; bu yüzden bayrak
   * orada sessizce yok sayılıyor — hata değil, o tarafta yapılacak bir şey
   * olmadığı için.
   */
  cacheSystem?: boolean;
}

export interface ModelResult<T> {
  /** Şemaya uyan çıktı; üretilemediyse null. */
  parsed: T | null;
  /**
   * Sağlayıcının güvenlik katmanı isteği reddetti mi?
   *
   * Çağıran taraf için "boş yanıt"tan FARKLI bir olay: `understand` bunu
   * gördüğünde niyeti `disallowed` sayıyor. İki sağlayıcı bunu farklı
   * bildiriyor (Anthropic `stop_reason`, Gemini `blockReason`/`finishReason`)
   * ve fark burada kapanıyor.
   */
  refused: boolean;
}

/** Sağlayıcı bir kez loglanır; her turda tekrar yazmak gürültü olurdu. */
let announced = false;

function announce(provider: LlmProvider): void {
  if (announced) return;
  announced = true;

  console.info(
    `[llm] Sağlayıcı: ${provider} (${provider === "gemini" ? GEMINI_MODEL : CHAT_MODEL})`,
  );
}

/**
 * Yapılandırılmış bir model çağrısı yapar.
 *
 * @throws Ağ/HTTP hatalarını OLDUĞU GİBİ fırlatır — çağıran taraf kendi
 *   yedeğine düşmek için bunu bekliyor. Şemaya uymayan çıktı ise hata değil:
 *   `parsed: null` döner.
 */
export async function callModel<T>(call: ModelCall<T>): Promise<ModelResult<T>> {
  const provider = activeProvider();
  if (!provider) return { parsed: null, refused: false };

  announce(provider);

  return provider === "gemini" ? callGemini(call) : callAnthropic(call);
}

// ---------------------------------------------------------------------------
// Anthropic
// ---------------------------------------------------------------------------

async function callAnthropic<T>({
  schema,
  system,
  user,
  maxTokens,
  timeoutMs,
  maxRetries = 0,
  cacheSystem = false,
}: ModelCall<T>): Promise<ModelResult<T>> {
  const client = anthropicClient(timeoutMs, maxRetries);

  const response = await client.messages.parse({
    model: CHAT_MODEL,
    /**
     * `output_config` YALNIZCA `format` içerir. Buraya `effort` EKLEME: efor
     * parametresi Haiku 4.5'te desteklenmiyor ve istek 400 ile reddedilir.
     * `thinking` de gönderilmiyor — Haiku 4.5 düşünmeyi varsayılan olarak
     * kapalı çalıştırır (bkz. models.ts).
     */
    output_config: { format: zodOutputFormat(schema as z.ZodType) },
    max_tokens: maxTokens,
    system: cacheSystem ? cachedSystem(system) : system,
    messages: [{ role: "user", content: user }],
  });

  // Güvenlik sınıflandırıcısı reddettiyse içerik boş/kısmi olur.
  if (response.stop_reason === "refusal") {
    return { parsed: null, refused: true };
  }

  return {
    parsed: (response.parsed_output as T | null) ?? null,
    refused: false,
  };
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

async function callGemini<T>({
  schema,
  system,
  user,
  maxTokens,
  timeoutMs,
  maxRetries = 0,
}: ModelCall<T>): Promise<ModelResult<T>> {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      /**
       * Yapılandırılmış çıktı: iki alan birlikte şart. `responseMimeType`
       * olmadan `responseSchema` yok sayılıyor ve model serbest metin
       * döndürüyor — sonra JSON.parse patlıyor.
       */
      responseMimeType: "application/json",
      responseSchema: toGeminiSchema(schema),
      maxOutputTokens: maxTokens,
      /**
       * Sıcaklık 0: dört çağrının hepsi ÇIKARIM yapıyor, metin üretmiyor.
       * Aynı girdiye farklı cevap vermesi istenen bir şey değil — plan
       * üretiminde bu tutarsızlık zaten bir kez sorun olmuştu (aynı ürüne
       * bakan iki kullanıcı farklı sorular görüyordu, bkz. CategoryProfile).
       */
      temperature: 0,
      /**
       * DÜŞÜNMEYİ KAPAT.
       *
       * Gemini 2.5 ailesinde düşünme varsayılan olarak AÇIK ve düşünme
       * jetonları `maxOutputTokens` bütçesinden yeniyor. Kapatılmazsa şema
       * yarıda kesilebiliyor — Anthropic tarafındaki `max_tokens` tuzağının
       * birebir aynısı (bkz. models.ts).
       */
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  /**
   * Yeniden deneme ELDE: SDK yok, dolayısıyla `maxRetries` sözleşmesini burada
   * karşılamak gerekiyor. Sözleşmenin iki tarafta aynı olması şart — çağıran
   * taraf "plan üretimi bir kez daha denenir" diyerek 1 veriyor ve bunun
   * sağlayıcıya göre değişmesi, aynı kodun iki farklı davranışı olması olurdu.
   */
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(
        `${GEMINI_ENDPOINT}/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            /**
             * Anahtar BAŞLIKTA, sorgu dizesinde değil. Sorgu dizesine
             * konulduğunda vekil ve sunucu erişim loglarına düz metin olarak
             * düşüyor.
             */
            "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );

      if (!response.ok) {
        /**
         * Gövde hata mesajına EKLENMİYOR. Sağlayıcı hata gövdesinde isteğin
         * kendisini yansıtabiliyor ve o gövde sistem promptumuzu taşıyor;
         * loga yalnızca durum kodu çıkar (bkz. llm-error.ts).
         */
        const error = new Error(`Gemini isteği başarısız.`) as Error & {
          status: number;
        };
        error.status = response.status;

        // 4xx yeniden denemeye değmez: aynı istek aynı cevabı alır.
        if (response.status < 500) throw error;

        lastError = error;
        continue;
      }

      const payload = (await response.json()) as GeminiResponse;

      if (payload.promptFeedback?.blockReason) {
        return { parsed: null, refused: true };
      }

      const candidate = payload.candidates?.[0];

      if (candidate?.finishReason === "SAFETY") {
        return { parsed: null, refused: true };
      }

      const text = candidate?.content?.parts?.[0]?.text;
      if (!text) return { parsed: null, refused: false };

      /**
       * Ayrıştırma hatası HATA DEĞİL, boş sonuç.
       *
       * `finishReason === "MAX_TOKENS"` durumunda gövde yarım bir JSON olarak
       * geliyor. Bunu fırlatmak çağıranı yedeğine düşürür — ki zaten istediğimiz
       * o; ama bir de log kirletmesine gerek yok, `null` aynı kapıya çıkıyor.
       */
      try {
        const result = schema.safeParse(JSON.parse(text));
        return { parsed: result.success ? result.data : null, refused: false };
      } catch {
        return { parsed: null, refused: false };
      }
    } catch (cause) {
      lastError = cause;

      // Süre aşımı ve 4xx için tekrar denenmiyor; ikisi de kesin sonuç.
      const status = (cause as { status?: number } | null)?.status;
      if (typeof status === "number" && status < 500) throw cause;
      if (cause instanceof Error && cause.name === "TimeoutError") throw cause;
    }
  }

  throw lastError ?? new Error("Gemini isteği tamamlanamadı.");
}

// ---------------------------------------------------------------------------
// Şema dönüşümü
// ---------------------------------------------------------------------------

/**
 * Zod şemasını Gemini'nin `responseSchema` biçimine çevirir.
 *
 * Gemini, OpenAPI şemasının DAR bir alt kümesini kabul ediyor. Zod'un ürettiği
 * JSON Schema fazlasını taşıyor ve fazlalık sessizce yok sayılmıyor — istek
 * 400 ile reddediliyor. Bu yüzden çıktı budanıyor:
 *
 *   `$schema`, `additionalProperties`  -> atılıyor (kabul edilmiyor)
 *   `anyOf: [X, {type:"null"}]`        -> `{...X, nullable: true}`
 *
 * İkinci dönüşüm zorunlu: şemalarımızda bol bol `.nullable()` var (bkz.
 * understand.ts) ve zod bunu `anyOf` olarak yazıyor. Gemini `anyOf` içinde
 * `"null"` tipini tanımıyor.
 */
function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  return prune(z.toJSONSchema(schema, { io: "output" }) as JsonSchema);
}

interface JsonSchema {
  [key: string]: unknown;
  type?: string | string[];
  anyOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
}

/** Gemini'nin kabul ettiği alanlar. Listede olmayan her şey düşüyor. */
const ALLOWED_KEYS = new Set([
  "type",
  "format",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "minItems",
  "maxItems",
  "anyOf",
]);

function prune(node: JsonSchema): Record<string, unknown> {
  /**
   * `.nullable()` kalıbı: iki seçenekten biri `null` tipi. Null olmayan dalı
   * alıp üzerine `nullable` işaretini koyuyoruz.
   */
  if (Array.isArray(node.anyOf)) {
    const nullable = node.anyOf.some((entry) => entry.type === "null");
    const concrete = node.anyOf.filter((entry) => entry.type !== "null");

    if (nullable && concrete.length === 1) {
      return { ...prune(concrete[0]), nullable: true };
    }
  }

  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(node)) {
    if (!ALLOWED_KEYS.has(key)) continue;

    if (key === "properties" && value && typeof value === "object") {
      const properties: Record<string, unknown> = {};

      for (const [name, child] of Object.entries(value as Record<string, JsonSchema>)) {
        properties[name] = prune(child);
      }

      output.properties = properties;
      continue;
    }

    if (key === "items" && value && typeof value === "object") {
      output.items = prune(value as JsonSchema);
      continue;
    }

    if (key === "anyOf" && Array.isArray(value)) {
      output.anyOf = (value as JsonSchema[]).map(prune);
      continue;
    }

    output[key] = value;
  }

  return output;
}
