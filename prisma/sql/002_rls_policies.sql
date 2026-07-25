-- ---------------------------------------------------------------------------
-- 002 — Row Level Security (RLS) politikaları
-- ---------------------------------------------------------------------------
-- Ne zaman çalıştırılır: 001'den sonra, Supabase SQL Editor'de bir kez.
--
-- ÖNEMLİ — bu neden gerekli:
-- Prisma, Supabase'e `postgres` rolüyle bağlanır ve bu rol RLS'i BAYPAS EDER.
-- Yani sunucu tarafındaki Prisma sorgularınız bu politikalardan etkilenmez;
-- yetkilendirmeyi orada kendi kodunuzda yapmalısınız (örn. sorguya
-- `where userId = session.user.id` eklemek).
--
-- Buradaki politikalar ikinci savunma hattıdır: `NEXT_PUBLIC_SUPABASE_ANON_KEY`
-- tarayıcıya gönderildiği için Supabase REST/Realtime uçları herkese açıktır.
-- RLS açılmazsa o uçlardan tüm tablo okunabilir. Supabase, RLS'siz public
-- tabloları zaten güvenlik uyarısı olarak raporlar.
--
-- Script idempotent'tir.
-- ---------------------------------------------------------------------------

alter table public.users         enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.messages      enable row level security;
alter table public.product_cache enable row level security;

-- Not: `(select auth.uid())` sarmalaması bilinçlidir. auth.uid() doğrudan
-- yazılırsa her satır için yeniden değerlendirilir; select içine alınınca
-- Postgres tek sefer hesaplayıp önbelleğe alır (Supabase'in önerdiği kalıp).

-- --- users ------------------------------------------------------------------
drop policy if exists "users_select_own" on public.users;
create policy "users_select_own"
  on public.users for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "users_update_own" on public.users;
create policy "users_update_own"
  on public.users for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- INSERT / DELETE politikası yok: bu tabloyu yalnızca 001'deki
-- `security definer` trigger'lar yazar.

-- --- chat_sessions ----------------------------------------------------------
drop policy if exists "chat_sessions_select_own" on public.chat_sessions;
create policy "chat_sessions_select_own"
  on public.chat_sessions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chat_sessions_insert_own" on public.chat_sessions;
create policy "chat_sessions_insert_own"
  on public.chat_sessions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_sessions_update_own" on public.chat_sessions;
create policy "chat_sessions_update_own"
  on public.chat_sessions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_sessions_delete_own" on public.chat_sessions;
create policy "chat_sessions_delete_own"
  on public.chat_sessions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Anonim oturumlar (user_id IS NULL) bilerek dışarıda bırakıldı: bunlara
-- yalnızca sunucu tarafındaki Prisma erişir, tarayıcıdan erişilemez.

-- --- messages ---------------------------------------------------------------
-- Mesajın sahipliği, bağlı olduğu oturumun sahipliğinden türetilir.
drop policy if exists "messages_select_own" on public.messages;
create policy "messages_select_own"
  on public.messages for select
  to authenticated
  using (
    exists (
      select 1
      from public.chat_sessions as s
      where s.id = messages.session_id
        and s.user_id = (select auth.uid())
    )
  );

drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_insert_own"
  on public.messages for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.chat_sessions as s
      where s.id = messages.session_id
        and s.user_id = (select auth.uid())
    )
  );

-- Mesajlar değiştirilemez ve silinemez: sohbet geçmişi append-only'dir.

-- --- product_cache ----------------------------------------------------------
-- Ürün verisi herkese açık bilgidir; okuma serbest, yazma yalnızca sunucuda
-- (Prisma / service_role) yapılır.
drop policy if exists "product_cache_select_all" on public.product_cache;
create policy "product_cache_select_all"
  on public.product_cache for select
  to anon, authenticated
  using (true);
