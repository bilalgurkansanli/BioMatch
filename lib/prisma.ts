import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

/**
 * Prisma Client tekil örneği (singleton).
 *
 * Neden singleton? Her `new PrismaClient()` kendi bağlantı havuzunu açar.
 * Next.js geliştirme modunda Hot Module Replacement modülleri sürekli yeniden
 * değerlendirir; önlem alınmazsa her kayıtta yeni bir havuz açılır ve
 * Postgres kısa sürede "too many connections" hatası verir. Bu yüzden
 * geliştirmede örneği `globalThis` üzerinde saklıyoruz.
 *
 * Prisma 7 notu: Rust query engine kaldırıldı; SQL bağlantısı artık bir
 * driver adapter (burada `pg`) üzerinden kurulur.
 */

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL tanımlı değil. `.env.example` dosyasını `.env.local` olarak kopyalayıp doldurun.",
  );
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    /**
     * Serverless ortamda her istek yeni bir lambda örneğinde çalışabilir.
     * Havuzu küçük tutuyoruz; asıl havuzlama Supabase tarafında PgBouncer
     * ile yapılıyor (DATABASE_URL'deki `pgbouncer=true&connection_limit=1`).
     */
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  return new PrismaClient({
    adapter,
    // Geliştirmede yavaş sorguları görebilmek için uyarı ve hataları logla.
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
