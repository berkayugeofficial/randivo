-- =====================================================================
-- E-posta dogrulama
-- Kayitta (ve ekip hesabi acilinca) kullaniciya dogrulama baglantisi gider. Dogrulanmamis e-posta
-- panelde uyari olarak gosterilir (yanlis yazilmis e-postaya sifre sifirlama bagantisi gidemez).
-- Tabloya uygulama rolu dogrudan erisemez; sadece asagidaki fonksiyonlarla.
-- =====================================================================

alter table users add column email_verified_at timestamptz;
-- Bu ozellikten once acilmis hesaplar dogrulanmis sayilir (onlara uyari cikmaz)
update users set email_verified_at = created_at where email_verified_at is null;

create table email_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  email citext not null, -- baglanti hangi adres icin gonderildi (adres sonradan degisirse eski baglanti gecersiz)
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on email_verifications (user_id);
alter table email_verifications enable row level security;
alter table email_verifications force row level security;

/**
 * Dogrulanmamis kullanici icin yeni baglanti olusturur; oncekiler gecersiz olur.
 * Zaten dogrulanmissa hicbir sey dondurmez. Baglanti her zaman kullanicinin KENDI adresine gider.
 */
create or replace function auth_create_email_verification(p_user_id uuid, p_token_hash text, p_ttl_minutes int)
returns table (email text, name text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare u record;
begin
  select x.id, x.email, x.name into u from users x where x.id = p_user_id and x.email_verified_at is null;
  if not found then return; end if;
  update email_verifications v set used_at = now() where v.user_id = u.id and v.used_at is null;
  insert into email_verifications (user_id, token_hash, email, expires_at)
    values (u.id, p_token_hash, u.email, now() + make_interval(mins => least(greatest(p_ttl_minutes, 5), 2880)));
  return query select u.email::text, u.name;
end $$;

/** Baglantiyi kullanir (tek kullanim): e-postayi dogrulanmis yapar. */
create or replace function auth_consume_email_verification(p_token_hash text)
returns table (user_id uuid, tenant_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  update email_verifications v set used_at = now()
  from users u
  where v.token_hash = p_token_hash and v.used_at is null and v.expires_at > now()
    and u.id = v.user_id and u.email = v.email
  returning v.user_id, u.tenant_id into r;
  if not found then return; end if;
  update users set email_verified_at = coalesce(email_verified_at, now()) where id = r.user_id;
  insert into audit_logs (tenant_id, user_id, action, entity, entity_id)
    values (r.tenant_id, r.user_id, 'auth.email_verified', 'user', r.user_id::text);
  return query select r.user_id, r.tenant_id;
end $$;

-- Temizlik: eski dogrulama kayitlari da silinir
create or replace function housekeeping() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from rate_limits where window_start < now() - interval '1 day';
  delete from sessions where expires_at < now();
  delete from password_resets where created_at < now() - interval '7 days';
  delete from email_verifications where created_at < now() - interval '7 days';
$$;

revoke all on function auth_create_email_verification(uuid, text, int), auth_consume_email_verification(text) from public;
grant execute on function auth_create_email_verification(uuid, text, int), auth_consume_email_verification(text) to app_user;
