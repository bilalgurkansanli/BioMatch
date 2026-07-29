import "server-only";

import { CHAT_RETENTION_DAYS } from "./retention";

/**
 * ---------------------------------------------------------------------------
 * Süresi dolan verinin silinmesi
 * ---------------------------------------------------------------------------
 * Üç işi tek yerde toplar; üçü de aynı sebeple var: ücretsiz Supabase 500 MB.
 *
 *   1. `CHAT_RETENTION_DAYS` günden eski sohbetler silinir.
 *   2. Süresi geçmiş `ProductCache` satırları silinir.
 *   3. Bu sorguların kendisi veritabanına dokunduğu için proje UYANIK kalır.
 *
 * Üçüncüsü yan etki değil, kasıtlı: ücretsiz Supabase projeleri 7 gün istek
 * almazsa duraklatılıyor ve site kırılıyor. Günlük çalışan bu iş, kimse
 * girmese bile projeyi ayakta tutuyor.
 *
 * `ProductCache` temizliği neden burada: kodda başka hiçbir yerde silme yoktu.
 * `expiresAt` yazılıyor ama okunmuyordu, yani tablo sonsuza kadar büyüyordu —
 * sorgu başına 40 satır. Sohbet verisinden çok daha hızlı şişen taraf burası.
 *
 * `server-only`: bu modülün yanlışlıkla bir Client Component'ten import
 * edilmesi derlemeyi ANINDA kırsın. Sessizce tarayıcı paketine Prisma
 * sürüklemek, bu dosyanın bir kez düştüğü tuzaktı.
 * ---------------------------------------------------------------------------
 */

export interface PurgeResult {
  sessions: number;
  products: number;
}

export async function purgeExpired(): Promise<PurgeResult> {
  const { prisma } = await import("@/lib/prisma");

  const cutoff = new Date(
    Date.now() - CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );

  /**
   * Mesajlar ayrıca silinmez: `Message.sessionId` üzerinde `onDelete: Cascade`
   * var (bkz. prisma/schema.prisma), oturum gidince mesajları da gider.
   */
  const sessions = await prisma.chatSession.deleteMany({
    where: { updatedAt: { lt: cutoff } },
  });

  const products = await prisma.productCache.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  /**
   * `guest_usage` BİLEREK temizlenmiyor.
   *
   * Misafirin arama hakkı ömürlük (bkz. lib/chat/tier.ts); satırı silmek o
   * hakkı sessizce yenilerdi ve "bir kez" sınırı fiilen "ayda bir kez"e
   * dönerdi. Boyut da sorun değil: satır başına ~80 bayt, 100 bin misafir
   * ~8 MB — 500 MB'lık sınırın yanında ihmal edilebilir.
   *
   * `daily_usage` de temizlenmiyor ama sebebi farklı: eski günlerin satırları
   * zaten sorgulanmıyor ve büyüme hızı düşük. Şişmeye başlarsa `day` indeksi
   * üzerinden toplu silinebilir — orada silmek bir hakkı geri vermez.
   */
  return { sessions: sessions.count, products: products.count };
}
