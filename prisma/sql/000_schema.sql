-- ---------------------------------------------------------------------------
-- 000 — Veritabanı şeması
-- ---------------------------------------------------------------------------
-- Bu dosya `prisma/schema.prisma` içeriğinden üretilmiştir
-- (`prisma migrate diff --from-empty`). `npm run db:push` ile aynı sonucu verir.
--
-- NE ZAMAN KULLANILIR: Prisma CLI'ı veritabanına bağlayamadığında ya da
-- şemayı Supabase panelinden kurmak istediğinde. Bağlantı dizesine ve
-- veritabanı şifresine ihtiyaç duymaz.
--
-- NASIL: Supabase Dashboard > SQL Editor > New query > bu dosyanın tamamını
-- yapıştır > Run. Ardından 001 ve 002'yi aynı şekilde çalıştır.
--
-- Şemayı ileride `prisma/schema.prisma` üzerinden değiştirirsen bu dosya
-- bayatlar; tekrar üretmek için:
--   npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
-- ---------------------------------------------------------------------------

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "message_role" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "conversation_stage" AS ENUM ('GREETING', 'PRODUCT_TYPE', 'PRIORITIES', 'RECOMMENDATION', 'COMPLETED');

-- CreateEnum
CREATE TYPE "marketplace" AS ENUM ('TRENDYOL', 'HEPSIBURADA', 'AMAZON_TR');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "full_name" TEXT,
    "avatar_url" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "title" TEXT,
    "stage" "conversation_stage" NOT NULL DEFAULT 'GREETING',
    "product_category" TEXT,
    "budget_min" DECIMAL(12,2),
    "budget_max" DECIMAL(12,2),
    "preferences" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "role" "message_role" NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "token_count" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_cache" (
    "id" UUID NOT NULL,
    "marketplace" "marketplace" NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "category" TEXT NOT NULL,
    "image_url" TEXT,
    "product_url" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'TRY',
    "rating" DECIMAL(2,1),
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "specs" JSONB,
    "in_stock" BOOLEAN NOT NULL DEFAULT true,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "chat_sessions_user_id_updated_at_idx" ON "chat_sessions"("user_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "messages_session_id_created_at_idx" ON "messages"("session_id", "created_at");

-- CreateIndex
CREATE INDEX "product_cache_category_price_idx" ON "product_cache"("category", "price");

-- CreateIndex
CREATE INDEX "product_cache_expires_at_idx" ON "product_cache"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "product_cache_marketplace_external_id_key" ON "product_cache"("marketplace", "external_id");

-- AddForeignKey
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

