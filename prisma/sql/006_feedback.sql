-- ---------------------------------------------------------------------------
-- 006 — Kullanıcı geri bildirimi
-- ---------------------------------------------------------------------------
-- `prisma db push` çalıştırılamıyorsa bu dosya Supabase > SQL Editor'de elle
-- çalıştırılabilir. Prisma'nın üreteceği DDL ile birebir aynıdır.
--
-- `user_id` NULL OLAMAZ: misafir geri bildirim gönderemiyor. Sebebi ürün
-- kararı değil, teknik zorunluluk — misafirin gönderdiği metne dönülemez ve
-- günlük sınır yalnızca IP'ye dayanabilirdi; CGNAT arkasında bu, bir kişinin
-- bütün bir ağı susturması demek olurdu.
--
-- SAKLAMA: bu satırlar 30 günlük temizlikte SİLİNMEZ (bkz. lib/chat/purge.ts).
-- Geri bildirim sohbet gibi geçici bir kayıt değil; okunup üzerine iş
-- yapılacak bir girdi.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.feedback (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  session_id uuid,
  message    text NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);

-- "Bu kullanıcı bugün kaç tane gönderdi" sorgusu için; günlük sınır ayrı bir
-- sayaç tablosuyla değil, satırların kendisiyle ölçülüyor.
CREATE INDEX IF NOT EXISTS feedback_user_id_created_at_idx
  ON public.feedback (user_id, created_at);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- Bu tabloya YALNIZCA sunucu erişir (Prisma, postgres rolü — RLS'i baypas
-- eder). Tarayıcıdan gelen anon/authenticated rolleri için hiçbir politika
-- tanımlanmaz; RLS açık + politika yok = kimse okuyamaz, kimse yazamaz.
--
-- Burada RLS iki şeyi birden koruyor: başkalarının yazdığı geri bildirimleri
-- okumayı ve günlük sınırı istemciden yazarak aşmayı.
-- ---------------------------------------------------------------------------

ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
