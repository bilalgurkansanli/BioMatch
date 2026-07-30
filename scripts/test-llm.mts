/**
 * ---------------------------------------------------------------------------
 * Sağlayıcı testi — dört LLM çağrısı da etkin sağlayıcıdan geçiyor mu?
 * ---------------------------------------------------------------------------
 * Kullanım: npm run test:llm
 *
 * NEDEN BU BETİK VAR: yedek sağlayıcı (Gemini) yazıldığında anahtar yoktu, yani
 * o yol HİÇ ÇALIŞTIRILMADAN teslim edildi. Kod derleniyor ve şema dönüşümü
 * yazıldı, ama "çalışıyor" demek için bir kanıt yoktu.
 *
 * Sağlayıcıyı değiştiren kişinin ihtiyacı olan şey tek bir komut: anahtarı
 * `.env.local`'e yazıp bunu koşuyor. Dördü de ✓ ise sistem o sağlayıcıdan
 * yürüyor; biri ✗ ise hangi çağrının bozuk olduğu görünüyor.
 *
 * Ağ ERİŞİMİ VE KREDİ HARCAR: dört gerçek model çağrısı yapar. Ürün verisi
 * çekmez, veritabanına yazmaz.
 *
 * Sağlayıcıyı zorlamak için:
 *   LLM_PROVIDER=gemini npm run test:llm
 *   LLM_PROVIDER=anthropic npm run test:llm
 * ---------------------------------------------------------------------------
 */

import { config } from "dotenv";
config({ path: ".env.local" });

const { activeModel, activeProvider } = await import("../lib/chat/provider");
const { understand } = await import("../lib/chat/understand");
const { buildCategoryPlan } = await import("../lib/chat/plan");
const { answerProductQuestion } = await import("../lib/chat/answer");
const { selectProducts } = await import("../lib/chat/select");

const provider = activeProvider();

if (!provider) {
  console.log(
    "Hiçbir model anahtarı tanımlı değil.\n" +
      "`.env.local` içine GEMINI_API_KEY ya da ANTHROPIC_API_KEY yazın.",
  );
  process.exit(1);
}

console.log(`Sağlayıcı: ${provider}  Model: ${activeModel()}\n`);

let failures = 0;

async function check(
  label: string,
  run: () => Promise<{ ok: boolean; detail: string }>,
): Promise<void> {
  const startedAt = Date.now();

  try {
    const { ok, detail } = await run();
    if (!ok) failures += 1;

    console.log(
      `  ${ok ? "✓" : "✗"} ${label.padEnd(26)} ${String(Date.now() - startedAt).padStart(6)} ms  ${detail}`,
    );
  } catch (cause) {
    failures += 1;
    const message = cause instanceof Error ? cause.message : String(cause);
    console.log(`  ✗ ${label.padEnd(26)} ${String(Date.now() - startedAt).padStart(6)} ms  HATA: ${message}`);
  }
}

/**
 * 1) ANLAMA — `source: "llm"` gelmesi şart.
 *
 * Bu tek alan bütün testin özü: kural tabanlı yedek de aynı tipi döndürüyor,
 * yani model hiç çalışmasa bile fonksiyon başarılı görünür. "llm" değeri,
 * cevabın gerçekten sağlayıcıdan geldiğinin tek kanıtı.
 */
await check("understand", async () => {
  const result = await understand("3000 TL altı kablosuz oyuncu mouse", null);

  return {
    ok: result.source === "llm" && result.categoryLabel !== null,
    detail: `source=${result.source} kategori=${result.categoryLabel ?? "-"} bütçe=${result.budgetMax ?? "-"}`,
  };
});

/**
 * 2) PLAN — `source: "llm"` ve en az bir soru.
 *
 * Önbellek ATLANIYOR: veritabanında kayıtlı bir plan varsa model hiç
 * çağrılmaz ve test hiçbir şey doğrulamamış olur.
 */
await check("buildCategoryPlan", async () => {
  const { plan } = await buildCategoryPlan("kablosuz kulaklık", {
    ignoreCache: true,
  });

  return {
    ok: plan !== null && plan.source === "llm" && plan.questions.length > 0,
    detail: plan
      ? `source=${plan.source} soru=${plan.questions.length} terim="${plan.searchTerm}"`
      : "plan üretilemedi",
  };
});

/** 3) CEVAP — metin dönmeli; null "üretilemedi" demek. */
await check("answerProductQuestion", async () => {
  const text = await answerProductQuestion(
    "Kablosuz ve kablolu mouse arasındaki fark nedir?",
    null,
    null,
    [],
    null,
    [],
  );

  return {
    ok: typeof text === "string" && text.length > 0,
    detail: text ? `"${text.slice(0, 60)}…"` : "yanıt üretilemedi",
  };
});

/**
 * 4) SEÇİM — `source: "llm"` gelmesi şart.
 *
 * Skor sırasına düşen yedek `source: "score"` döndürüyor; testin ayırt ettiği
 * şey bu.
 */
await check("selectProducts", async () => {
  const result = await selectProducts({
    categoryLabel: "kablosuz oyuncu mouse",
    preferences: ["Kullanım alanı? → Oyun", "Bağlantı? → Kablosuz"],
    budgetMin: null,
    budgetMax: 3000,
    candidates: [
      { id: "a", name: "Logitech G305 Lightspeed Kablosuz", brand: "Logitech", price: 1547, sellerCount: 99 },
      { id: "b", name: "Razer Viper V3 HyperSpeed", brand: "Razer", price: 2607, sellerCount: 11 },
      { id: "c", name: "SteelSeries Rival 3 Gen 2 Kablosuz", brand: "SteelSeries", price: 1599, sellerCount: 91 },
      { id: "d", name: "Logitech G102 Kablolu", brand: "Logitech", price: 499, sellerCount: 40 },
    ],
    min: 2,
    max: 3,
  });

  return {
    ok: result.source === "llm" && result.ids.length >= 2,
    detail: `source=${result.source} seçim=[${result.ids.join(", ")}] gerekçe=${Object.keys(result.reasons).length}`,
  };
});

console.log(
  failures === 0
    ? `\nDördü de çalışıyor — sistem ${provider} üzerinden yürüyor.`
    : `\n${failures} çağrı başarısız. Yukarıdaki satırlara bakın.`,
);

process.exit(failures === 0 ? 0 : 1);
