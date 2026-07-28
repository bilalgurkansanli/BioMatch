/**
 * ---------------------------------------------------------------------------
 * Kendi API anahtarı — biçim ve sızıntı testi
 * ---------------------------------------------------------------------------
 * Anahtar bir kimlik bilgisi olduğu için buradaki iddialar davranış değil
 * GÜVENLİK iddiaları:
 *
 *   1. Biçim elemesi yanlış yapıştırılan metni yakalıyor
 *   2. Anahtar başlıktan okunuyor, gövdeden değil
 *   3. Hata özetleri anahtarı maskeliyor
 *   4. Hata sınıflandırması doğru (401/403 -> geçersiz, 429 -> kota)
 *
 * Kullanım: npm run test:apikey       (canlı bölüm için: LIVE=1)
 * ---------------------------------------------------------------------------
 */

import {
  API_KEY_HEADER,
  classifyApiKeyFailure,
  describeApiError,
  looksLikeApiKey,
  readApiKey,
  redactKeys,
} from "../lib/chat/api-key";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(56)} ${ok ? "" : `beklenen=${expected} gelen=${actual}`}`,
  );
}

// ---------------------------------------------------------------------------

console.log("\n=== Biçim elemesi ===");

const VALID = "sk-ant-api03-" + "a".repeat(40);

check("gerçekçi anahtar kabul edilir", looksLikeApiKey(VALID), true);
check("baş/son boşluk temizlenir", looksLikeApiKey(`  ${VALID}  `), true);
check("boş metin reddedilir", looksLikeApiKey(""), false);
check("önek yoksa reddedilir", looksLikeApiKey("a".repeat(50)), false);
check("başka servisin anahtarı reddedilir", looksLikeApiKey("sk-proj-abc123xyz"), false);
check("parola gibi metin reddedilir", looksLikeApiKey("benim-sifrem-1234"), false);
check("çok kısa değer reddedilir", looksLikeApiKey("sk-ant-abc"), false);

// ---------------------------------------------------------------------------

console.log("\n=== İstekten okuma ===");

const withHeader = new Request("https://x.test/api/chat", {
  method: "POST",
  headers: { [API_KEY_HEADER]: VALID },
});
check("başlıktan okunur", readApiKey(withHeader), VALID);

const noHeader = new Request("https://x.test/api/chat", { method: "POST" });
check("başlık yoksa null", readApiKey(noHeader), null);

const badHeader = new Request("https://x.test/api/chat", {
  method: "POST",
  headers: { [API_KEY_HEADER]: "yanlis-yapistirilmis-metin" },
});
check("biçimi tutmayan değer yok sayılır", readApiKey(badHeader), null);

// Anahtar GÖVDEDE gelirse okunmamalı — sözleşme başlık üzerinden.
const inBody = new Request("https://x.test/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ apiKey: VALID, sessionId: null, message: "merhaba" }),
});
check("gövdedeki anahtar okunmaz", readApiKey(inBody), null);

// ---------------------------------------------------------------------------

console.log("\n=== Sızıntı savunması ===");

check(
  "düz metinde maskelenir",
  redactKeys(`anahtar ${VALID} reddedildi`),
  "anahtar sk-ant-*** reddedildi",
);

check(
  "birden fazla geçiş maskelenir",
  redactKeys(`${VALID} ve ${VALID}`),
  "sk-ant-*** ve sk-ant-***",
);

/**
 * Asıl senaryo: bazı HTTP istemcileri hata mesajına isteğin kendisini
 * iliştiriyor. Loga giden özet anahtarı taşımamalı.
 */
const leakyError = Object.assign(
  new Error(`401 Unauthorized — authorization: Bearer ${VALID}`),
  { status: 401 },
);

const described = describeApiError(leakyError);
check("hata özeti anahtarı içermez", described.includes(VALID), false);
check("hata özeti durum kodunu taşır", described.startsWith("HTTP 401"), true);

// ---------------------------------------------------------------------------

console.log("\n=== Hata sınıflandırma ===");

check("401 -> geçersiz", classifyApiKeyFailure({ status: 401 }), "invalid");
check("403 -> geçersiz", classifyApiKeyFailure({ status: 403 }), "invalid");
check("429 -> kota", classifyApiKeyFailure({ status: 429 }), "quota");
check("500 -> anahtar sorunu değil", classifyApiKeyFailure({ status: 500 }), null);
check("ağ hatası -> anahtar sorunu değil", classifyApiKeyFailure(new Error("fetch failed")), null);

// ---------------------------------------------------------------------------

if (process.env.LIVE === "1") {
  console.log("\n=== Canlı: geçersiz anahtar sunucuyu düşürmüyor (LIVE=1) ===");

  const BASE = process.env.BASE ?? "http://localhost:3000";
  const fakeKey = "sk-ant-api03-" + "0".repeat(40);

  try {
    const response = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", [API_KEY_HEADER]: fakeKey },
      body: JSON.stringify({ sessionId: null, message: "Kablosuz kulaklık arıyorum" }),
      signal: AbortSignal.timeout(60_000),
    });

    check("HTTP 200 döner (sohbet kesilmez)", response.status, 200);

    const data = await response.json();
    check("anahtar sorunu bildirilir", data.apiKeyFailure, "invalid");
    check("yine de yanıt üretilir", typeof data.message?.content === "string", true);
    check(
      "yanıt anahtarı yankılamaz",
      JSON.stringify(data).includes(fakeKey),
      false,
    );
  } catch (cause) {
    failures++;
    console.log(`  ✗ canlı test başarısız: ${(cause as Error).message}`);
  }
} else {
  console.log("\n(canlı bölüm atlandı — LIVE=1 ile çalıştırın)");
}

console.log(
  `\n${failures === 0 ? "TÜM TESTLER GEÇTİ" : `${failures} TEST BAŞARISIZ`}\n`,
);

process.exit(failures === 0 ? 0 : 1);
