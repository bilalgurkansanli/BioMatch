/**
 * ---------------------------------------------------------------------------
 * Kullanım sayaçlarını sıfırlar — GELİŞTİRME İÇİN
 * ---------------------------------------------------------------------------
 * Kullanım: npm run quota:reset
 *
 * Neden gerekli: misafirin arama hakkı ÖMÜRLÜK (bkz. lib/chat/tier.ts). Kotayı
 * açık tutup akışı test etmek isteyen geliştirici ilk aramadan sonra kalıcı
 * olarak kilitleniyor. Alternatif, kotayı `ENFORCE_FREE_QUOTA="false"` ile
 * tamamen kapatmaktı — ama o zaman kilit davranışı hiç GÖRÜLEMİYOR ve yalnızca
 * üretimde ortaya çıkıyor. İkisinden de kötü bir seçenek: yazdığın korumayı
 * test edememek.
 *
 * ÜRETİMDE ÇALIŞTIRMAYIN: bu betik herkesin hakkını geri verir.
 * ---------------------------------------------------------------------------
 */

import { config } from "dotenv";
config({ path: ".env.local" });

const { prisma } = await import("../lib/prisma");

const guest = await prisma.guestUsage.deleteMany({});
const daily = await prisma.dailyUsage.deleteMany({});

console.log(`guest_usage : ${guest.count} satır silindi (ömürlük misafir hakkı)`);
console.log(`daily_usage : ${daily.count} satır silindi (üyelerin günlük hakkı)`);
console.log("\nHerkesin arama hakkı sıfırlandı.");

process.exit(0);
