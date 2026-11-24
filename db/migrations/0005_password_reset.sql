-- =====================================================================
-- Sifre sifirlama
-- Tek kullanimlik, kisa omurlu baglanti. Veritabaninda sadece tokenin SHA-256 ozeti saklanir.
-- Tabloya uygulama rolu dogrudan erisemez; sadece asagidaki fonksiyonlarla.
-- =====================================================================

create table password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on password_resets (user_id);
alter table password_resets enable row level security;
alter table password_resets force row level security;

/**
 * E-posta kayitliysa yeni sifirlama baglantisi olusturur; kullanicinin onceki kullanilmamis baglantilari gecersiz olur.
 * Kayitli degilse hicbir sey dondurmez (cagiran taraf yine ayni yaniti verir: e-posta tahmini yapilamaz).
 */
create or replace function auth_create_reset(p_email text, p_token_hash text, p_ttl_minutes int)
returns table (user_id uuid, tenant_id uuid, name text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare u record;
begin
  select x.id, x.tenant_id, x.name into u from users x where x.email = p_email::citext;
  if not found then return; end if;
  update password_resets r set used_at = now() where r.user_id = u.id and r.used_at is null;
  insert into password_resets (user_id, tenant_id, token_hash, expires_at)
    values (u.id, u.tenant_id, p_token_hash, now() + make_interval(mins => least(greatest(p_ttl_minutes, 5), 120)));
  return query select u.id, u.tenant_id, u.name;
end $$;

-- Baglanti gecerli mi (sayfa acilirken). Sadece maskelenmis e-posta dondurur.
create or replace function auth_find_reset(p_token_hash text)
returns table (email_hint text)
language sql stable security definer set search_path = public, pg_temp as $$
  select left(u.email::text, 2) || '•••@' || split_part(u.email::text, '@', 2)
  from password_resets r join users u on u.id = r.user_id
  where r.token_hash = p_token_hash and r.used_at is null and r.expires_at > now()
$$;

/**
 * Baglantiyi kullanip sifreyi degistirir (atomik, tek kullanim). Hesap kilidi kalkar,
 * kullanicinin tum oturumlari kapatilir (sifresi calinmis olabilecek cihazlar dahil).
 */
create or replace function auth_consume_reset(p_token_hash text, p_password_hash text)
returns table (user_id uuid, tenant_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  update password_resets x set used_at = now()
  where x.token_hash = p_token_hash and x.used_at is null and x.expires_at > now()
  returning x.user_id, x.tenant_id into r;
  if not found then return; end if;
  update users set password_hash = p_password_hash, failed_logins = 0, locked_until = null where id = r.user_id;
  delete from sessions where sessions.user_id = r.user_id;
  insert into audit_logs (tenant_id, user_id, action, entity, entity_id)
    values (r.tenant_id, r.user_id, 'auth.password_reset', 'user', r.user_id::text);
  return query select r.user_id, r.tenant_id;
end $$;

-- Temizlik: eski sifirlama kayitlari da silinir
create or replace function housekeeping() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from rate_limits where window_start < now() - interval '1 day';
  delete from sessions where expires_at < now();
  delete from password_resets where created_at < now() - interval '7 days';
$$;

revoke all on function auth_create_reset(text, text, int), auth_find_reset(text), auth_consume_reset(text, text) from public;
grant execute on function auth_create_reset(text, text, int), auth_find_reset(text), auth_consume_reset(text, text) to app_user;
