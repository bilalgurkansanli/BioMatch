/**
 * ---------------------------------------------------------------------------
 * Kota sayacı — harcama ve İADE
 * ---------------------------------------------------------------------------
 * Kullanım: npm run test:quota   (DATABASE_URL gerekir)
 *
 * SENTETİK KİMLİKLE çalışır: kendi ürettiği özetlere yazar ve sonunda o
 * satırları siler. `npm run quota:reset` gibi herkesin hakkını silmez —
 * o betik üretimde çalıştırılamaz, bu çalıştırılabilir.
 *
 * SABİTLEDİĞİ DAVRANIŞ ve neden önemli:
 *
 *   1. İade sayacı GERÇEKTEN düşürüyor. Düşürmezse, kaynak arızasında
 *      kullanıcıya verdiğimiz "hakkını iade ettim" sözü yalan olur
 *      (bkz. lib/chat/conversation.ts).
 *   2. Sayaç SIFIRIN ALTINA inmiyor. İnseydi, arıza yaşayan kullanıcı hiç
 *      kazanmadığı aramalar biriktirirdi.
 *   3. Satır yokken iade patlamıyor — iade edilecek harcama da yok demektir.
 *   4. Ömürlük (misafir) ve günlük (üye) pencerelerin İKİSİ de çalışıyor;
 *      ikisi ayrı tabloya yazıyor.
 * ---------------------------------------------------------------------------
 */

import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const { consumeQuota, readQuota, refundQuota } = await import("../lib/chat/quota");
const { prisma } = await import("../lib/prisma");

const OMURLUK = { searches: 3, messages: 0, window: "lifetime", maxMessageChars: 0 } as const;
const GUNLUK = { searches: 3, messages: 0, window: "daily", maxMessageChars: 0 } as const;

/** Gerçek kimliklerle çakışmayacak sentetik özetler (64 hex). */
const OMURLUK_HASH = "f".repeat(8) + "biomatchtest".padEnd(56, "0").slice(0, 56);
const GUNLUK_HASH = "e".repeat(8) + "biomatchtest".padEnd(56, "0").slice(0, 56);

let hata = 0;

function kontrol(etiket: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) hata++;
  console.log(
    `${ok ? "  GECTI " : "X KALDI"}  ${etiket}` +
      (ok ? ` — ${JSON.stringify(actual)}` : ` — beklenen ${JSON.stringify(expected)}, gelen ${JSON.stringify(actual)}`),
  );
}

async function temizle() {
  await prisma.guestUsage.deleteMany({ where: { identityHash: OMURLUK_HASH } });
  await prisma.dailyUsage.deleteMany({ where: { identityHash: GUNLUK_HASH } });
}

await temizle();

try {
  // --- Ömürlük (misafir) ---------------------------------------------------
  console.log("\n=== Ömürlük pencere (misafir) ===");

  kontrol("satır yokken iade patlamıyor", (await refundQuota(OMURLUK_HASH, OMURLUK)).used, 0);

  await consumeQuota(OMURLUK_HASH, OMURLUK);
  await consumeQuota(OMURLUK_HASH, OMURLUK);
  kontrol("iki harcama sonrası", (await readQuota(OMURLUK_HASH, OMURLUK)).used, 2);

  kontrol("bir iade sonrası", (await refundQuota(OMURLUK_HASH, OMURLUK)).used, 1);
  kontrol("ikinci iade sonrası", (await refundQuota(OMURLUK_HASH, OMURLUK)).used, 0);

  // Asıl koruma: taban sıfır.
  await refundQuota(OMURLUK_HASH, OMURLUK);
  await refundQuota(OMURLUK_HASH, OMURLUK);
  kontrol("fazladan iade SIFIRIN ALTINA inmiyor", (await readQuota(OMURLUK_HASH, OMURLUK)).used, 0);

  // --- Günlük (üye) --------------------------------------------------------
  console.log("\n=== Günlük pencere (üye) ===");

  await consumeQuota(GUNLUK_HASH, GUNLUK);
  kontrol("bir harcama sonrası", (await readQuota(GUNLUK_HASH, GUNLUK)).used, 1);
  kontrol("iade sonrası", (await refundQuota(GUNLUK_HASH, GUNLUK)).used, 0);

  // --- Pencereler birbirine karışmıyor -------------------------------------
  console.log("\n=== Pencereler ayrı tabloda ===");
  await consumeQuota(OMURLUK_HASH, OMURLUK);
  kontrol("ömürlük harcandı", (await readQuota(OMURLUK_HASH, OMURLUK)).used, 1);
  kontrol("günlük etkilenmedi", (await readQuota(GUNLUK_HASH, GUNLUK)).used, 0);
} finally {
  await temizle();
  console.log("\nTest satırları silindi.");
}

console.log(hata === 0 ? "TUMU GECTI" : `${hata} KONTROL KALDI`);
process.exit(hata === 0 ? 0 : 1);
