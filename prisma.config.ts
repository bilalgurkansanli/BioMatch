import path from "node:path";

import { config as loadEnv } from "dotenv";
import { defineConfig, env } from "prisma/config";

/**
 * Prisma 7 artık .env dosyalarını kendiliğinden yüklemiyor; CLI komutları
 * (`prisma db push`, `prisma migrate`, `prisma studio`) çalışmadan önce
 * değişkenleri elle yüklememiz gerekiyor.
 *
 * Next.js'in sıralamasıyla uyumlu olmak için önce `.env.local` (gerçek
 * anahtarlar, git'e girmez), sonra `.env` okunur. dotenv daha önce tanımlanmış
 * bir değişkenin üzerine yazmaz; yani `.env.local` üstün gelir.
 *
 * ESM'de `import` ifadeleri yukarı taşınır (hoisting), bu yüzden yükleme
 * işlemini modül gövdesinde — `defineConfig` çağrısından önce — yapıyoruz.
 */
loadEnv({ path: path.join(__dirname, ".env.local") });
loadEnv({ path: path.join(__dirname, ".env") });

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
  },

  /**
   * DIRECT_URL YOKSA datasource HİÇ KURULMAZ. `prisma generate` veritabanına
   * bağlanmaz ve datasource istemez; ama `env("DIRECT_URL")` değişken yokken
   * yapılandırma dosyasının KENDİSİNİ yüklenemez kılıyordu. Sonuç: veritabanı
   * olmadan klonlayan biri `npm run build`'i (prisma generate && next build)
   * hiç geçemiyordu — oysa uygulama veritabanısız çalışacak şekilde yazıldı.
   *
   * `db push` / `migrate` / `studio` yine DIRECT_URL ister; değişken yoksa
   * Prisma'nın kendisi "datasource gerekli" hatasıyla durur.
   */
  datasource: process.env.DIRECT_URL ? {
    /**
     * DİKKAT: Bu URL yalnızca Prisma CLI tarafından kullanılır
     * (`db push`, `migrate`, `studio`). Uygulamanın çalışma anındaki bağlantısı
     * buradan DEĞİL, lib/prisma.ts içindeki driver adapter'dan gelir ve
     * DATABASE_URL'i (PgBouncer, port 6543) kullanır.
     *
     * Şema değişiklikleri PgBouncer üzerinden yapılamaz — DDL ifadeleri ve
     * advisory lock'lar doğrudan bağlantı ister. Bu yüzden CLI'ya Supabase'in
     * 5432 portundaki doğrudan bağlantısını (DIRECT_URL) veriyoruz.
     *
     * Not: Prisma 6'daki ayrı `directUrl` alanı v7'de kaldırıldı; ayrım artık
     * "CLI url'i" ile "adapter connection string'i" arasında yapılıyor.
     */
    url: env("DIRECT_URL"),
  } : undefined,
});
