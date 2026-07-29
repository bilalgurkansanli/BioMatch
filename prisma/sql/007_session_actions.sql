-- ---------------------------------------------------------------------------
-- 007 — Sohbet eylemleri: sabitleme ve paylaşım anahtarı
-- ---------------------------------------------------------------------------
-- `prisma db push` çalıştırılamıyorsa bu dosya Supabase > SQL Editor'de elle
-- çalıştırılabilir. Prisma'nın üreteceği DDL ile birebir aynıdır.
--
-- Script idempotent'tir; iki kez çalıştırmak zarar vermez.
--
-- İKİ ALAN TEK GÖÇTE eklenir. `share_token` bu adımda hiçbir kod tarafından
-- yazılmıyor (paylaşım akışı sonraki adımda gelecek); şimdiden eklenmesinin
-- tek sebebi aynı tabloya iki ayrı göç çalıştırmak zorunda kalmamak.
--
-- YENİDEN ADLANDIRMA için yeni kolon YOK: `title` zaten var ve şu an ilk
-- kullanıcı mesajından türetiliyor (bkz. lib/chat/session-store.ts,
-- `deriveTitle`). Kullanıcı elle bir ad verdiğinde aynı kolona yazılıyor.
--
-- SİLME için de kolon yok: satır gerçekten siliniyor. `messages` tablosundaki
-- yabancı anahtar ON DELETE CASCADE olduğu için mesajlar da gidiyor
-- (bkz. 000_schema.sql).
-- ---------------------------------------------------------------------------

ALTER TABLE public.chat_sessions
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

ALTER TABLE public.chat_sessions
  ADD COLUMN IF NOT EXISTS share_token text;

-- Paylaşım anahtarı benzersiz olmalı: bağlantı tek bir sohbete çözülmeli.
--
-- Kısmi indeks (`WHERE share_token IS NOT NULL`): paylaşılmamış sohbetlerin
-- hepsinde bu alan NULL ve Postgres'te NULL'lar benzersizlik kısıtını zaten
-- ihlal etmez, ama indeksin dışında tutulmaları onu küçük tutuyor —
-- satırların ezici çoğunluğu hiç paylaşılmayacak.
CREATE UNIQUE INDEX IF NOT EXISTS chat_sessions_share_token_key
  ON public.chat_sessions (share_token)
  WHERE share_token IS NOT NULL;

-- "Sabitlenmiş önce, sonra en yeni" sıralamasını karşılayan kapsayıcı indeks.
-- Mevcut (user_id, updated_at DESC) indeksi bu sıralamayı karşılamıyordu.
CREATE INDEX IF NOT EXISTS chat_sessions_user_pinned_updated_idx
  ON public.chat_sessions (user_id, is_pinned DESC, updated_at DESC);
