import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

import { CATEGORIES, type CategoryQuestion } from "@/lib/products/catalog";
import type { PriorityMode } from "@/lib/recommendation/score";

/**
 * ---------------------------------------------------------------------------
 * Doğal dil anlama (NLU)
 * ---------------------------------------------------------------------------
 * Kullanıcının serbest metnini yapılandırılmış alanlara çevirir:
 * kategori, bütçe aralığı ve bekleyen sorunun cevabı.
 *
 * İki yol vardır ve ikisi de AYNI tipi döndürür:
 *
 *   1. `ANTHROPIC_API_KEY` tanımlıysa → Claude ile yapılandırılmış çıkarım
 *   2. Tanımlı değilse (veya çağrı başarısızsa) → kural tabanlı çözümleyici
 *
 * Yedek yolun varlığı bilinçlidir: sohbetin akışı hiçbir zaman tek bir dış
 * servise bağımlı olmamalı. LLM'e ulaşılamadığında asistan aptallaşır ama
 * çalışmaya devam eder.
 * ---------------------------------------------------------------------------
 */

export interface Understanding {
  /** Tespit edilen kategori anahtarı; anlaşılmadıysa null. */
  category: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  /** Kullanıcı bütçe sınırı olmadığını söylediyse true. */
  budgetIrrelevant: boolean;
  /**
   * Bekleyen sorunun cevabı — yalnızca o sorunun geçerli seçenek
   * değerlerinden biri olabilir, aksi halde null.
   */
  answer: string | null;
  /** Hangi yolun kullanıldığı; loglama ve teşhis için. */
  source: "llm" | "rules";
}

/**
 * Şemadaki kategori seçenekleri. Literal önce yazılır ki tip, zod'un beklediği
 * "en az bir eleman" tuple'ına (`[string, ...string[]]`) uysun.
 */
const CATEGORY_OPTIONS: [string, ...string[]] = [
  "unknown",
  ...CATEGORIES.map((category) => category.key),
];

// ---------------------------------------------------------------------------
// 1) Claude ile yapılandırılmış çıkarım
// ---------------------------------------------------------------------------

/**
 * Tek ve sabit bir şema kullanılır: yapılandırılmış çıktı şemaları sunucu
 * tarafında derlenip 24 saat önbelleklenir, dinamik şema her istekte yeniden
 * derlenmesine yol açardı. Bekleyen sorunun seçenekleri bu yüzden şemaya değil,
 * prompt'a yazılır ve dönen değer sonradan doğrulanır.
 */
const ExtractionSchema = z.object({
  category: z
    .enum(CATEGORY_OPTIONS)
    .describe("Kullanıcının aradığı ürün kategorisi. Emin değilsen 'unknown'."),
  budgetMin: z
    .number()
    .nullable()
    .describe("TL cinsinden alt bütçe sınırı. Belirtilmediyse null."),
  budgetMax: z
    .number()
    .nullable()
    .describe("TL cinsinden üst bütçe sınırı. Belirtilmediyse null."),
  budgetIrrelevant: z
    .boolean()
    .describe("Kullanıcı bütçesinin önemli olmadığını söylediyse true."),
  answer: z
    .string()
    .nullable()
    .describe(
      "Sorulan sorunun cevabı. Verilen seçenek değerlerinden BİRİ olmalı; " +
        "kullanıcı cevaplamadıysa null.",
    ),
});

const SYSTEM_PROMPT = `Sen bir e-ticaret asistanının doğal dil anlama katmanısın.
Kullanıcının Türkçe mesajından yapılandırılmış alanları çıkarırsın.

Kurallar:
- Yalnızca mesajda GERÇEKTEN geçen bilgiyi çıkar. Tahmin yürütme, boşlukları doldurma.
- Bütçeyi TL cinsinden sayıya çevir: "2 bin" -> 2000, "1.500 TL" -> 1500.
- "1500 TL altı" gibi tek sınır verildiğinde budgetMax doldurulur, budgetMin null kalır.
- "1000-2000 arası" gibi aralıklarda ikisi de doldurulur.
- YAKLAŞIK ifadeler bir bütçedir, belirsizlik değil: "3000 civarı", "2 bin kadar",
  "5 bin gibi", "1500 falan", "10 bin bandında" -> budgetMax o sayı olur.
  Bunları boş bırakma; kullanıcı bütçesini söylemiştir.
- "farketmez", "önemli değil" gibi ifadelerde budgetIrrelevant true olur.
- answer alanına yalnızca sana verilen seçenek değerlerinden birini yaz.`;

/**
 * Yapılandırılmış çıkarım için kullanılan model.
 *
 * Haiku 4.5 bu iş için bilinçli bir tercih: görev dar ve şema sabit
 * (kategori, bütçe, tek seçenek). Bu tür çıkarımda büyük modelin getirisi
 * düşük, maliyet ve gecikme farkı yüksek — Haiku girdide ~5x, çıktıda ~5x
 * daha ucuz ve belirgin şekilde hızlı. Sohbetin her turunda çağrıldığı için
 * gecikme doğrudan kullanıcıya yansıyor.
 */
const MODEL = "claude-haiku-4-5";

function buildUserPrompt(
  message: string,
  pendingQuestion: CategoryQuestion | null,
): string {
  const questionBlock = pendingQuestion
    ? `\n\nAsistanın az önce sorduğu soru: "${pendingQuestion.prompt}"\n` +
      `Geçerli cevap değerleri: ${pendingQuestion.options
        .map((option) => `${option.value} ("${option.label}")`)
        .join(", ")}`
    : "\n\nAsistan şu an bir soru sormuş değil; answer alanını null bırak.";

  return `Kullanıcının mesajı:\n"""${message}"""${questionBlock}`;
}

async function understandWithClaude(
  message: string,
  pendingQuestion: CategoryQuestion | null,
): Promise<Understanding | null> {
  const client = new Anthropic();

  const response = await client.messages.parse({
    model: MODEL,
    /**
     * `output_config` YALNIZCA `format` içerir.
     *
     * Buraya `effort` EKLEME: efor parametresi Haiku 4.5'te desteklenmiyor ve
     * istek 400 ile reddedilir. (Opus/Sonnet 4.6+ modellerinde geçerli.)
     * Aynı şekilde `thinking` de gönderilmiyor — Haiku 4.5 düşünmeyi
     * varsayılan olarak kapalı çalıştırır, bu görev için istediğimiz de bu.
     */
    output_config: {
      format: zodOutputFormat(ExtractionSchema),
    },
    // Düşünme kapalı olduğu için çıktı yalnızca küçük bir JSON nesnesi;
    // 1024 fazlasıyla yeterli.
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserPrompt(message, pendingQuestion) }],
  });

  // Güvenlik sınıflandırıcısı isteği reddettiyse içerik boş/kısmi olur.
  if (response.stop_reason === "refusal") {
    return null;
  }

  const parsed = response.parsed_output;
  if (!parsed) return null;

  return {
    category: parsed.category === "unknown" ? null : parsed.category,
    budgetMin: parsed.budgetMin,
    budgetMax: parsed.budgetMax,
    budgetIrrelevant: parsed.budgetIrrelevant,
    answer: validateAnswer(parsed.answer, pendingQuestion),
    source: "llm",
  };
}

// ---------------------------------------------------------------------------
// 2) Kural tabanlı çözümleyici (yedek yol)
// ---------------------------------------------------------------------------

/** Türkçe metni karşılaştırmaya uygun hâle getirir. */
function normalizeText(input: string): string {
  return input
    .toLocaleLowerCase("tr-TR")
    .replaceAll("₺", " tl ")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/**
 * "1.500" -> 1500, "1,5" -> 1.5 çevirimi.
 * Türkçe'de nokta binlik, virgül ondalık ayırıcıdır.
 */
function parseTurkishNumber(raw: string): number {
  const thousandSeparated = /^\d{1,3}(\.\d{3})+$/.test(raw);
  const normalized = thousandSeparated
    ? raw.replaceAll(".", "")
    : raw.replaceAll(",", ".");

  return Number.parseFloat(normalized);
}

const IRRELEVANT_BUDGET_PATTERNS = [
  "farketmez",
  "fark etmez",
  "önemli değil",
  "onemli degil",
  "sınır yok",
  "sinir yok",
  "bütçe yok",
  "butce yok",
];

/**
 * Metinden bütçe aralığı çıkarır.
 * Desteklenen kalıplar: "1500 tl", "2 bin", "1000-2000 arası", "3000 üstü".
 */
function parseBudget(text: string): {
  min: number | null;
  max: number | null;
  irrelevant: boolean;
} {
  if (IRRELEVANT_BUDGET_PATTERNS.some((pattern) => text.includes(pattern))) {
    return { min: null, max: null, irrelevant: true };
  }

  const matches = [...text.matchAll(/(\d+(?:[.,]\d+)*)\s*(bin|k)?/g)];
  const values = matches
    .map((match) => {
      const value = parseTurkishNumber(match[1]);
      if (!Number.isFinite(value)) return null;
      // "2 bin" / "2k" -> 2000
      return match[2] ? value * 1000 : value;
    })
    .filter((value): value is number => value !== null && value > 0);

  if (values.length === 0) {
    return { min: null, max: null, irrelevant: false };
  }

  // İki sayı + aralık ifadesi -> alt ve üst sınır
  const isRange = /-|arası|arasi|ile|ila/.test(text);
  if (values.length >= 2 && isRange) {
    const sorted = [...values].sort((a, b) => a - b);
    return { min: sorted[0], max: sorted[sorted.length - 1], irrelevant: false };
  }

  const value = values[0];
  const isLowerBound = /en az|minimum|üstü|ustu|üzeri|uzeri|yukarı|yukari/.test(
    text,
  );

  // Varsayılan üst sınırdır: "1500 tl mouse" pratikte "1500 TL'ye kadar" demektir.
  return isLowerBound
    ? { min: value, max: null, irrelevant: false }
    : { min: null, max: value, irrelevant: false };
}

/** Anahtar kelimelerden kategori tespiti. */
function detectCategory(text: string): string | null {
  for (const category of CATEGORIES) {
    if (category.keywords.some((keyword) => text.includes(keyword))) {
      return category.key;
    }
  }
  return null;
}

/**
 * Eşleştirmede taşıyıcı olmayan, çok yaygın Türkçe kelimeler.
 * "Oyun için" etiketindeki "için" tek başına hiçbir şey ifade etmez.
 */
const STOPWORDS = new Set([
  "için",
  "icin",
  "ile",
  "olsun",
  "bir",
  "daha",
  "çok",
  "cok",
  "değil",
  "degil",
  "ama",
  "veya",
]);

/** Metni anlamlı kelimelere böler. */
function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(/[^0-9a-zçğıöşüâîû]+/i)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));
}

/**
 * Bekleyen sorunun cevabını metinden yakalar.
 *
 * İki aşamalı:
 *   1. Tam etiket ("kulak içi") veya değer ("inear") eşleşmesi
 *   2. AYIRT EDİCİ kelime eşleşmesi — yalnızca tek bir seçenekte geçen kelimeler
 *
 * 2. adımdaki "ayırt edicilik" şartı kritik: "Kulak üstü" ve "Kulak içi"
 * seçenekleri "kulak" kelimesini paylaşır. Paylaşılan kelimeye bakan bir
 * eşleştirici, "kulak içi" yazan kullanıcıya kulak üstü ürün önerir.
 *
 * Kelime bazlı karşılaştırma da şart: alt dize araması yapılsaydı "için"
 * kelimesi "içi" seçeneğini tetiklerdi.
 */
function detectAnswer(
  text: string,
  pendingQuestion: CategoryQuestion | null,
): string | null {
  if (!pendingQuestion) return null;

  // 1. Tam eşleşme
  for (const option of pendingQuestion.options) {
    if (text.includes(normalizeText(option.label)) || text.includes(option.value)) {
      return option.value;
    }
  }

  // 2. Ayırt edici kelime eşleşmesi
  const optionTokens = pendingQuestion.options.map((option) =>
    tokenize(option.label),
  );

  const frequency = new Map<string, number>();
  for (const tokens of optionTokens) {
    for (const token of new Set(tokens)) {
      frequency.set(token, (frequency.get(token) ?? 0) + 1);
    }
  }

  const textTokens = new Set(tokenize(text));

  for (const [index, tokens] of optionTokens.entries()) {
    const discriminating = tokens.filter(
      (token) => frequency.get(token) === 1 && textTokens.has(token),
    );

    if (discriminating.length > 0) {
      return pendingQuestion.options[index].value;
    }
  }

  return null;
}

function understandWithRules(
  message: string,
  pendingQuestion: CategoryQuestion | null,
): Understanding {
  const text = normalizeText(message);
  const budget = parseBudget(text);

  return {
    category: detectCategory(text),
    budgetMin: budget.min,
    budgetMax: budget.max,
    budgetIrrelevant: budget.irrelevant,
    answer: detectAnswer(text, pendingQuestion),
    source: "rules",
  };
}

// ---------------------------------------------------------------------------
// Ortak yardımcılar ve giriş noktası
// ---------------------------------------------------------------------------

/** Modelden gelen cevabı sorunun geçerli seçenekleriyle doğrular. */
function validateAnswer(
  answer: string | null,
  pendingQuestion: CategoryQuestion | null,
): string | null {
  if (!answer || !pendingQuestion) return null;

  const match = pendingQuestion.options.find(
    (option) => option.value === answer,
  );
  return match ? match.value : null;
}

/**
 * Kullanıcı mesajını yapılandırılmış alanlara çevirir.
 *
 * LLM yolu başarısız olursa (anahtar yok, ağ hatası, kota, reddetme) sessizce
 * kural tabanlı yola düşer — sohbet asla bu yüzden kesilmez.
 */
export async function understand(
  message: string,
  pendingQuestion: CategoryQuestion | null,
): Promise<Understanding> {
  const rules = understandWithRules(message, pendingQuestion);

  if (!process.env.ANTHROPIC_API_KEY) {
    return rules;
  }

  try {
    const llm = await understandWithClaude(message, pendingQuestion);
    if (!llm) return rules;

    // Kurallar bir alanı yakalayıp model kaçırdıysa birleştir: iki yolun
    // birleşimi tek başına her birinden daha iyi sonuç veriyor.
    return {
      category: llm.category ?? rules.category,
      budgetMin: llm.budgetMin ?? rules.budgetMin,
      budgetMax: llm.budgetMax ?? rules.budgetMax,
      budgetIrrelevant: llm.budgetIrrelevant || rules.budgetIrrelevant,
      answer: llm.answer ?? rules.answer,
      source: "llm",
    };
  } catch (cause) {
    console.warn("[understand] LLM çıkarımı başarısız, kurallara düşülüyor.", cause);
    return rules;
  }
}

/** `preferences.priority` değerini skorlama motorunun beklediği tipe çevirir. */
export function toPriorityMode(value: string | undefined): PriorityMode {
  return value === "budget" || value === "performance" ? value : "balanced";
}
