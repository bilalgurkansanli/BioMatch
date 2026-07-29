/**
 * ---------------------------------------------------------------------------
 * Katman sınırları testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:tier
 *
 * Sabitlediği davranış: misafir bir ürün listesi görecek kadar ilerleyebilmeli,
 * sonrasında kilitlenmeli. Bu iki cümle birbirini kolayca eziyor — kapıyı bir
 * adım erken kapatmak, misafirin hakkını hiç kullanamadan yakması demek.
 *
 * Kapı şartı iki yerde yazılı (erken kapı ve yanıttaki `locked`); ikisi de
 * aynı ifade olmak zorunda. Burada tek bir yardımcı üzerinden test ediliyor,
 * rotadaki iki kopyanın ayrışması hâlinde bu test değil canlı kullanım
 * kırılırdı — o yüzden ifade değişirse buraya da bakın.
 * ---------------------------------------------------------------------------
 */

import { isExhausted, type QuotaStatus } from "../lib/chat/quota";
import { TIER_LIMITS, resolveTier } from "../lib/chat/tier";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(58)}` +
      (ok ? "" : ` beklenen=${JSON.stringify(expected)} gelen=${JSON.stringify(actual)}`),
  );
}

/** Rotadaki kapı şartının aynısı (bkz. app/api/chat/route.ts). */
function isBlocked(
  quota: QuotaStatus,
  state: { hasPlan: boolean; shownCount: number },
): boolean {
  return isExhausted(quota) && (!state.hasPlan || state.shownCount > 0);
}

function quota(used: number, limit: number): QuotaStatus {
  return { used, limit, allowed: used < limit, enforced: true };
}

// ---------------------------------------------------------------------------

console.log("\n=== Katman çözümü ===");

check("giriş yok → misafir", resolveTier({ isSignedIn: false }), "guest");
check("giriş var → üye", resolveTier({ isSignedIn: true }), "member");

console.log("\n=== Sınırlar ===");

check("misafir: 1 arama", TIER_LIMITS.guest.searches, 1);
check("misafir: ömürlük pencere", TIER_LIMITS.guest.window, "lifetime");
check("misafir: 200 karakter", TIER_LIMITS.guest.maxMessageChars, 200);
check("üye: 3 arama", TIER_LIMITS.member.searches, 3);
check("üye: günlük pencere", TIER_LIMITS.member.window, "daily");
check("üye: 500 karakter", TIER_LIMITS.member.maxMessageChars, 500);

console.log("\n=== Misafirin tek araması: hak yanmadan tamamlanmalı ===");

const GUEST = TIER_LIMITS.guest.searches;

// 1. mesaj: "kulaklık arıyorum" — henüz hiç harcama yok.
check(
  "ilk mesaj (hak dolu, plan yok) → geçer",
  isBlocked(quota(0, GUEST), { hasPlan: false, shownCount: 0 }),
  false,
);

/*
  Hak, plan kurulduğu anda harcanıyor: soru-cevap AŞAMASINDA sayaç zaten dolu.
  Bu satır regresyonun bekçisi — kapı `isExhausted` tek başına olsaydı misafir
  burada kilitlenir ve tek hakkını hiçbir şey görmeden yakardı.
*/
check(
  "sorular sorulurken (hak dolu, plan var, liste yok) → GEÇMELİ",
  isBlocked(quota(GUEST, GUEST), { hasPlan: true, shownCount: 0 }),
  false,
);

check(
  "liste görüldükten sonra → kilit",
  isBlocked(quota(GUEST, GUEST), { hasPlan: true, shownCount: 5 }),
  true,
);

check(
  "yeni sohbet açıp baştan denerse → kilit",
  isBlocked(quota(GUEST, GUEST), { hasPlan: false, shownCount: 0 }),
  true,
);

console.log("\n=== Üye: üçüncü aramasına kadar serbest ===");

const MEMBER = TIER_LIMITS.member.searches;

check("1 arama harcadı → yeni arama açabilir", isBlocked(quota(1, MEMBER), { hasPlan: false, shownCount: 0 }), false);
check("2 arama harcadı → yeni arama açabilir", isBlocked(quota(2, MEMBER), { hasPlan: false, shownCount: 0 }), false);
check("3 arama harcadı → kilit", isBlocked(quota(3, MEMBER), { hasPlan: false, shownCount: 0 }), true);
check(
  "3'üncü aramanın listesini görmeden serbest",
  isBlocked(quota(3, MEMBER), { hasPlan: true, shownCount: 0 }),
  false,
);

console.log("\n=== Kota ölçülemiyorsa kimse kilitlenmez ===");

/*
  `enforced: false` — DATABASE_URL yok ya da sayaç okunamadı. Bu durumda AÇIK
  BAŞARISIZ olunuyor: ölçemediğimiz bir sınır yüzünden kullanıcıyı kapıda
  bırakmak, sayacın koruduğu şeyden pahalıya gelirdi.
*/
check(
  "sayaç kapalıyken sayı ne olursa olsun geçer",
  isBlocked({ used: 99, limit: 1, allowed: false, enforced: false }, { hasPlan: false, shownCount: 0 }),
  false,
);

// ---------------------------------------------------------------------------

console.log(
  failures === 0
    ? "\n✓ Tüm katman testleri geçti.\n"
    : `\n✗ ${failures} test başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);
