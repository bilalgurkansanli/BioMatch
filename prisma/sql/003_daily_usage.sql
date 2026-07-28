-- ---------------------------------------------------------------------------
-- 003 — Günlük kullanım sayacı
-- ---------------------------------------------------------------------------
-- `prisma db push` çalıştırılamıyorsa bu dosya Supabase > SQL Editor'de elle
-- çalıştırılabilir. Prisma'nın üreteceği DDL ile birebir aynıdır.
--
-- GİZLİLİK: bu tabloda IP adresi tutulmaz. `identity_hash`, IP'nin sunucu
-- tarafındaki bir tuzla karıştırılmış SHA-256 özetidir (bkz. lib/chat/quota.ts).
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.daily_usage (
  id            uuid PRIMARY KEY,
  identity_hash char(64) NOT NULL,
  day           date NOT NULL,
  count         integer NOT NULL DEFAULT 0,
  created_at    timestamptz(6) NOT NULL DEFAULT now(),
  updated_at    timestamptz(6) NOT NULL
);

-- Kimlik başına günde tek satır: upsert'in doğal anahtarı.
CREATE UNIQUE INDEX IF NOT EXISTS daily_usage_identity_hash_day_key
  ON public.daily_usage (identity_hash, day);

-- Eski günleri toplu temizlemek için.
CREATE INDEX IF NOT EXISTS daily_usage_day_idx
  ON public.daily_usage (day);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- Bu tabloya YALNIZCA sunucu erişir (Prisma, postgres rolü — RLS'i baypas
-- eder). Tarayıcıdan gelen anon/authenticated rolleri için hiçbir politika
-- tanımlanmaz; RLS açık + politika yok = kimse okuyamaz, kimse yazamaz.
--
-- Sayaçların istemciden okunabilmesi, bir kullanıcının başkalarının kullanım
-- alışkanlıklarını görebilmesi demek olurdu.
-- ---------------------------------------------------------------------------

ALTER TABLE public.daily_usage ENABLE ROW LEVEL SECURITY;
