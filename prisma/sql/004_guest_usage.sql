-- ---------------------------------------------------------------------------
-- 004 — Misafirin ömürlük kullanım sayacı
-- ---------------------------------------------------------------------------
-- `prisma db push` çalıştırılamıyorsa bu dosya Supabase > SQL Editor'de elle
-- çalıştırılabilir. Prisma'nın üreteceği DDL ile birebir aynıdır.
--
-- `daily_usage`'dan farkı tek şey: gün bileşeni yok, dolayısıyla sayaç HİÇ
-- sıfırlanmaz. Misafirin bir arama hakkı var ve yenilenmiyor; devamı için giriş
-- yapması gerekiyor (bkz. lib/chat/tier.ts).
--
-- GİZLİLİK: burada da IP adresi tutulmaz. `identity_hash`, IP'nin sunucu
-- tarafındaki bir tuzla karıştırılmış SHA-256 özetidir (bkz. lib/chat/quota.ts).
--
-- SAKLAMA: bu satırlar 30 günlük sohbet temizliğinde SİLİNMEZ. Silinselerdi
-- ömürlük hak sessizce yenilenir ve sınır fiilen aylık bir sınıra dönerdi
-- (bkz. lib/chat/purge.ts).
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.guest_usage (
  identity_hash char(64) PRIMARY KEY,
  count         integer NOT NULL DEFAULT 0,
  created_at    timestamptz(6) NOT NULL DEFAULT now(),
  updated_at    timestamptz(6) NOT NULL
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- Bu tabloya YALNIZCA sunucu erişir (Prisma, postgres rolü — RLS'i baypas
-- eder). Tarayıcıdan gelen anon/authenticated rolleri için hiçbir politika
-- tanımlanmaz; RLS açık + politika yok = kimse okuyamaz, kimse yazamaz.
--
-- Burada RLS ayrıca bir SINIRI koruyor: istemci bu tabloya yazabilseydi kendi
-- sayacını sıfırlayıp sınırsız misafir hakkı üretebilirdi.
-- ---------------------------------------------------------------------------

ALTER TABLE public.guest_usage ENABLE ROW LEVEL SECURITY;
