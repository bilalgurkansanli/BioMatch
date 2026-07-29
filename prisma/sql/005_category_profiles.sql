-- ---------------------------------------------------------------------------
-- 005 — Kategori profili ve arama önbelleği
-- ---------------------------------------------------------------------------
-- `prisma db push` çalıştırılamıyorsa bu dosya Supabase > SQL Editor'de elle
-- çalıştırılabilir.
--
-- İkisi de daha önce SÜREÇ BELLEĞİNDEYDİ ve Vercel her soğuk başlangıçta
-- belleği sildiği için üretimde fiilen yoktular:
--
--   category_profiles — plan yeniden üretiliyordu ve ÜRETİLEN SORULAR
--                       DEĞİŞİYORDU. Aynı ürüne bakan iki kullanıcı farklı
--                       sorular görüyordu; asıl sorun maliyet değil buydu.
--   search_cache      — aynı arama yeniden Firecrawl'a gidiyordu, yani en kıt
--                       kaynağımız krediler yanıyordu.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.category_profiles (
  key                text PRIMARY KEY,
  plan               jsonb,
  akakce_slug        text,
  akakce_filters     jsonb,
  filters_expires_at timestamptz(6),
  created_at         timestamptz(6) NOT NULL DEFAULT now(),
  updated_at         timestamptz(6) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.search_cache (
  key        text PRIMARY KEY,
  products   jsonb NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  expires_at timestamptz(6) NOT NULL
);

-- Bayat kayıtları toplu temizlemek için.
CREATE INDEX IF NOT EXISTS search_cache_expires_at_idx
  ON public.search_cache (expires_at);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- Yalnızca sunucu erişir (Prisma, postgres rolü — RLS'i baypas eder).
-- Tarayıcı rolleri için politika tanımlanmaz: RLS açık + politika yok =
-- kimse okuyamaz, kimse yazamaz.
--
-- Bu tablolar kişisel veri taşımıyor ama yazma yetkisi verilmesi ciddi olurdu:
-- `category_profiles.plan` kullanıcıya SORULAN SORULARI belirliyor ve
-- `search_cache.products` gösterilen ÜRÜNLERİ. İkisi de istemciden
-- yazılabilseydi arayüzün içeriği dışarıdan kontrol edilebilirdi.
-- ---------------------------------------------------------------------------

ALTER TABLE public.category_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_cache ENABLE ROW LEVEL SECURITY;
