import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

import { findCategory } from "@/lib/products/catalog";

import {
  SYSTEM_IDENTITY,
  USER_TEXT_CLOSE,
  USER_TEXT_OPEN,
  isDisallowedCategory,
  sanitizeModelText,
  sanitizeUserText,
  toCategoryKey,
} from "./safety";

/**
 * ---------------------------------------------------------------------------
 * Kategori planı
 * ---------------------------------------------------------------------------
 * Kullanıcı ne ararsa arasın ("deniz gözlüğü", "kamp sandalyesi", "kedi maması")
 * asistanın soracağı filtreleme sorularını ve arama terimini üretir.
 *
 * Önceki tasarımda kategoriler kodda SABİTTİ; listede olmayan her ürün
 * "anlayamadım" ile karşılanıyordu. Artık:
 *
 *   1. Küratörlü kategori (mouse, kulaklık, laptop, robot süpürge)
 *      -> elle yazılmış, denenmiş sorular kullanılır
 *   2. Diğer her şey
 *      -> LLM o kategoriye uygun 2 soru üretir
 *
 * Küratörlü yolun korunma sebebi: o dört kategorinin soruları test edildi ve
 * mock katalog yedeği onlara bağlı. LLM'e gereksiz yere para ödemeyiz.
 * ---------------------------------------------------------------------------
 */

export interface PlanQuestion {
  /** `preferences` içindeki anahtar. Yalnızca [a-z0-9_] içerir. */
  id: string;
  prompt: string;
  options: { label: string; value: string }[];
}

export interface CategoryPlan {
  /** Normalize anahtar — `ChatSession.productCategory` olarak saklanır. */
  key: string;
  /** Kullanıcıya gösterilen ad: "deniz gözlüğü". */
  label: string;
  /** Pazaryeri aramasına yazılacak terim. */
  searchTerm: string;
  /**
   * Ürün başlığında aranacak kelimeler — arama sonucu alakasız ürün
   * getirdiğinde eleme için (bkz. scrapers/parse.ts).
   */
  keywords: string[];
  questions: PlanQuestion[];
  /** Planın nereden geldiği; teşhis için. */
  source: "curated" | "llm" | "fallback";
}

const MODEL = "claude-haiku-4-5";

/** Üretilen soru ve seçenek sayısı sınırları. */
const MAX_QUESTIONS = 2;
const MAX_OPTIONS = 4;

// ---------------------------------------------------------------------------
// Şema
// ---------------------------------------------------------------------------

const PlanSchema = z.object({
  allowed: z
    .boolean()
    .describe(
      "Bu ürün Türkiye'de yasal olarak satılabiliyorsa true. Silah, uyuşturucu, " +
        "reçeteli ilaç, sahte/replika ürün, çalıntı mal gibi taleplerde false.",
    ),
  label: z
    .string()
    .describe(
      "Ürün kategorisinin Türkçe, tekil, sade adı. Örn: 'deniz gözlüğü', " +
        "'kamp sandalyesi', 'kedi maması'. Marka veya sıfat ekleme.",
    ),
  searchTerm: z
    .string()
    .describe(
      "Pazaryeri arama kutusuna yazılacak terim. Genelde label ile aynıdır.",
    ),
  keywords: z
    .array(z.string())
    .describe(
      "Ürün başlığında geçmesi beklenen 1-3 ayırt edici kelime. " +
        "Alakasız sonuçları elemek için kullanılır. Örn: ['gözlük', 'deniz'].",
    ),
  questions: z
    .array(
      z.object({
        id: z
          .string()
          .describe("Kısa İngilizce anahtar, yalnızca küçük harf: 'usage', 'size'."),
        prompt: z.string().describe("Kullanıcıya sorulacak kısa Türkçe soru."),
        options: z
          .array(
            z.object({
              label: z.string().describe("Butonda görünecek kısa Türkçe metin."),
              value: z
                .string()
                .describe("Kısa İngilizce değer, yalnızca küçük harf: 'adult'."),
            }),
          )
          .describe("2-4 seçenek. Son seçenek genelde 'Farketmez' olur."),
      }),
    )
    .describe(
      "Bu ürünü seçerken gerçekten fark yaratan EN FAZLA 2 soru. " +
        "Bütçe SORMA, o ayrıca soruluyor. Fiyat/kalite önceliği de SORMA.",
    ),
});

const PLAN_PROMPT = `Görevin: verilen ürün kategorisi için alışveriş asistanının
soracağı filtreleme sorularını üretmek.

İyi soru: seçimi gerçekten daraltır ve pazaryeri aramasında karşılığı vardır.
  "deniz gözlüğü" -> kullanım (yüzme/dalış/çocuk), camlı mı numaralı mı
  "kamp sandalyesi" -> taşınabilirlik, kapasite
Kötü soru: cevabı ürün sayfasında olmayan, öznel ya da çok teknik sorular.

Kurallar:
- En fazla 2 soru, her soruda 2-4 seçenek.
- Bütçe ve fiyat/performans önceliği sorma; onları sistem ayrıca soruyor.
- id ve value alanları kısa, küçük harf, İngilizce ve tiresiz olsun.
- prompt ve label alanları Türkçe ve kısa olsun.`;

// ---------------------------------------------------------------------------
// Doğrulama ve temizlik
// ---------------------------------------------------------------------------

/** Anahtarları güvenli hâle getirir: yalnızca küçük harf ve alt çizgi. */
function toSafeKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
}

/**
 * Modelden dönen soruları güvenli ve tutarlı hâle getirir.
 *
 * Üretilen metinler kullanıcıya doğrudan gösterildiği için burada süzülür;
 * geçersiz olanlar sessizce atılır (soru olmaması, bozuk soru olmasından iyi).
 */
function normalizeQuestions(
  raw: z.infer<typeof PlanSchema>["questions"],
): PlanQuestion[] {
  const seenIds = new Set<string>();
  const questions: PlanQuestion[] = [];

  for (const question of raw.slice(0, MAX_QUESTIONS)) {
    const id = toSafeKey(question.id);

    // "priority" ve "budget" sistemin kendi soruları — çakışmamalı.
    if (!id || id === "priority" || id === "budget" || seenIds.has(id)) continue;

    const options: PlanQuestion["options"] = [];
    const seenValues = new Set<string>();

    for (const option of question.options.slice(0, MAX_OPTIONS)) {
      const value = toSafeKey(option.value);
      const label = sanitizeModelText(option.label, 40);

      if (!value || !label || seenValues.has(value)) continue;

      seenValues.add(value);
      options.push({ label, value });
    }

    const prompt = sanitizeModelText(question.prompt, 120);

    // Tek seçenekli soru kullanıcıya seçim sunmaz; anlamsız.
    if (!prompt || options.length < 2) continue;

    seenIds.add(id);
    questions.push({ id, prompt, options });
  }

  return questions;
}

// ---------------------------------------------------------------------------
// Küratörlü planlar
// ---------------------------------------------------------------------------

/** Elle yazılmış kategorilerden plan üretir. */
function curatedPlan(key: string): CategoryPlan | null {
  const category = findCategory(key);
  if (!category) return null;

  return {
    key: category.key,
    label: category.label,
    searchTerm: category.label,
    keywords: category.keywords,
    questions: category.questions.map((question) => ({
      id: question.id,
      prompt: question.prompt,
      options: [...question.options],
    })),
    source: "curated",
  };
}

/**
 * LLM yokken kullanılan plan: soru üretilemez, yalnızca kategori adıyla
 * arama yapılır. Asistan öncelik ve bütçeyi yine sorar.
 */
function fallbackPlan(label: string): CategoryPlan {
  const clean = sanitizeModelText(label, 48);

  return {
    key: toCategoryKey(clean),
    label: clean,
    searchTerm: clean,
    // Etiketin kendi kelimeleri alaka doğrulaması için yeterli.
    keywords: clean.split(/\s+/).filter((word) => word.length >= 3),
    questions: [],
    source: "fallback",
  };
}

// ---------------------------------------------------------------------------
// Önbellek
// ---------------------------------------------------------------------------

/**
 * Plan kategori başına bir kez üretilir. Aynı kategoriyi arayan her kullanıcı
 * için LLM çağırmanın anlamı yok — sorular kullanıcıya özel değil.
 */
const globalForPlans = globalThis as unknown as {
  biomatchPlans?: Map<string, CategoryPlan>;
};

const planCache = globalForPlans.biomatchPlans ?? new Map<string, CategoryPlan>();

if (process.env.NODE_ENV !== "production") {
  globalForPlans.biomatchPlans = planCache;
}

// ---------------------------------------------------------------------------
// Giriş noktası
// ---------------------------------------------------------------------------

export interface PlanResult {
  plan: CategoryPlan | null;
  /** Ürün yasa dışı/zararlı bulunduysa true — kullanıcıya kibarca reddedilir. */
  disallowed: boolean;
}

/**
 * Kategori etiketinden plan üretir.
 *
 * @param label Kullanıcının aradığı ürünün adı ("deniz gözlüğü").
 */
export async function buildCategoryPlan(label: string): Promise<PlanResult> {
  const cleanLabel = sanitizeUserText(label).slice(0, 60);
  if (!cleanLabel) return { plan: null, disallowed: false };

  // 1. Sunucu tarafı yasak listesi — modele hiç gitmeden.
  if (isDisallowedCategory(cleanLabel)) {
    return { plan: null, disallowed: true };
  }

  const key = toCategoryKey(cleanLabel);
  if (!key) return { plan: null, disallowed: false };

  // 2. Küratörlü kategori mi?
  const curated = curatedPlan(key);
  if (curated) return { plan: curated, disallowed: false };

  // 3. Önbellek
  const cached = planCache.get(key);
  if (cached) return { plan: cached, disallowed: false };

  // 4. LLM yoksa sade plana düş.
  if (!process.env.ANTHROPIC_API_KEY) {
    return { plan: fallbackPlan(cleanLabel), disallowed: false };
  }

  // 5. LLM ile üret
  try {
    const client = new Anthropic();

    const response = await client.messages.parse({
      model: MODEL,
      output_config: { format: zodOutputFormat(PlanSchema) },
      max_tokens: 1024,
      system: `${SYSTEM_IDENTITY}\n\n${PLAN_PROMPT}`,
      messages: [
        {
          role: "user",
          content:
            `Ürün kategorisi:\n${USER_TEXT_OPEN}\n${cleanLabel}\n${USER_TEXT_CLOSE}`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return { plan: null, disallowed: true };
    }

    const parsed = response.parsed_output;
    if (!parsed) return { plan: fallbackPlan(cleanLabel), disallowed: false };

    if (!parsed.allowed) return { plan: null, disallowed: true };

    const modelLabel = sanitizeModelText(parsed.label, 48) || cleanLabel;

    // Modelin döndürdüğü etiketi de yasak listesinden geçir: kullanıcı
    // dolambaçlı yazmış olabilir ("kendini savunma aleti" -> "sustalı bıçak").
    if (isDisallowedCategory(modelLabel)) {
      return { plan: null, disallowed: true };
    }

    const plan: CategoryPlan = {
      key,
      label: modelLabel,
      searchTerm: sanitizeModelText(parsed.searchTerm, 60) || modelLabel,
      keywords: parsed.keywords
        .map((keyword) => sanitizeModelText(keyword, 24).toLocaleLowerCase("tr-TR"))
        .filter((keyword) => keyword.length >= 3)
        .slice(0, 3),
      questions: normalizeQuestions(parsed.questions),
      source: "llm",
    };

    // Anahtar kelime üretilemediyse etiketin kendi kelimelerine düş.
    if (plan.keywords.length === 0) {
      plan.keywords = plan.label
        .toLocaleLowerCase("tr-TR")
        .split(/\s+/)
        .filter((word) => word.length >= 3);
    }

    planCache.set(key, plan);
    return { plan, disallowed: false };
  } catch (cause) {
    console.warn("[plan] Üretim başarısız, sade plana düşülüyor.", cause);
    return { plan: fallbackPlan(cleanLabel), disallowed: false };
  }
}
