-- ---------------------------------------------------------------------------
-- 001 — auth.users  ->  public.users senkronizasyonu
-- ---------------------------------------------------------------------------
-- Ne zaman çalıştırılır: `npx prisma db push` (veya migrate) tablolar
-- oluşturulduktan SONRA, bir kez. Supabase Dashboard > SQL Editor'e yapıştırıp
-- çalıştırın.
--
-- Neden gerekli: Kimlik doğrulama Supabase Auth ile yapılıyor ve kullanıcılar
-- Supabase'in yönettiği `auth.users` tablosunda duruyor. Prisma'nın o şemaya
-- dokunmaması için `public.users` bir ayna tablo olarak tutuluyor. Aşağıdaki
-- trigger'lar bu aynayı otomatik güncel tutar.
--
-- Script idempotent'tir; tekrar tekrar çalıştırılabilir.
-- ---------------------------------------------------------------------------

-- --- 1) Yeni kayıt / profil güncellemesi ------------------------------------
create or replace function public.handle_auth_user_upsert()
returns trigger
language plpgsql
security definer
-- Boş search_path, `security definer` fonksiyonlarda şema kaçırma (search_path
-- hijacking) saldırısını engeller. Bu yüzden her nesne tam nitelikli yazılır.
set search_path = ''
as $$
begin
  insert into public.users (id, email, full_name, avatar_url, created_at, updated_at)
  values (
    new.id,
    new.email,
    -- Sağlayıcıya göre isim farklı anahtarda gelebilir (Google: name, form: full_name).
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    now(),
    now()
  )
  on conflict (id) do update
    set email      = excluded.email,
        -- Sağlayıcı bu turda boş gönderdiyse mevcut değeri koru.
        full_name  = coalesce(excluded.full_name, users.full_name),
        avatar_url = coalesce(excluded.avatar_url, users.avatar_url),
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_upsert on auth.users;

create trigger on_auth_user_upsert
  after insert or update of email, raw_user_meta_data on auth.users
  for each row
  execute function public.handle_auth_user_upsert();

-- --- 2) Kullanıcı silindiğinde ----------------------------------------------
-- public.users silinince chat_sessions -> messages zinciri Prisma'nın
-- tanımladığı ON DELETE CASCADE ile temizlenir.
create or replace function public.handle_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.users where id = old.id;
  return old;
end;
$$;

drop trigger if exists on_auth_user_delete on auth.users;

create trigger on_auth_user_delete
  after delete on auth.users
  for each row
  execute function public.handle_auth_user_delete();

-- --- 3) Mevcut kullanıcıları geri doldur (backfill) --------------------------
-- Trigger kurulmadan önce oluşmuş hesaplar varsa onları da aynaya taşır.
insert into public.users (id, email, full_name, avatar_url, created_at, updated_at)
select
  u.id,
  u.email,
  coalesce(
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'name'
  ),
  u.raw_user_meta_data ->> 'avatar_url',
  coalesce(u.created_at, now()),
  now()
from auth.users as u
on conflict (id) do nothing;
