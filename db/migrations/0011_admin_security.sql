-- =====================================================================
-- Yonetici paneli guvenligi
--  * Iki adimli giris (TOTP: Google/Microsoft Authenticator) + tek kullanimlik yedek kodlar
--  * Oturum: sifre sonrasi "yarim" oturum (sadece kod ekrani), kod sonrasi tam oturum
--  * Hareketsizlikte (30 dk) ve en fazla 8 saatte oturum kapanir
-- =====================================================================

alter table platform_admins add column totp_secret_enc text;      -- AES-256-GCM ile sifreli
alter table platform_admins add column totp_enabled_at timestamptz;
alter table platform_admins add column totp_last_step bigint;     -- ayni kod iki kez kullanilamaz

create table platform_admin_backup_codes (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references platform_admins(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on platform_admin_backup_codes (admin_id);
alter table platform_admin_backup_codes enable row level security;
alter table platform_admin_backup_codes force row level security;

alter table platform_admin_sessions add column mfa_ok boolean not null default false;
alter table platform_admin_sessions add column last_seen_at timestamptz not null default now();
-- Eski (tek adimli) oturumlar gecersiz
delete from platform_admin_sessions;

-- ---------------------------------------------------------------------
-- Oturumlar
-- ---------------------------------------------------------------------
drop function if exists admin_session_create(uuid, text, int, text, text);
create function admin_session_create(p_admin uuid, p_token_hash text, p_minutes int, p_ip text, p_ua text, p_mfa_ok boolean)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from platform_admin_sessions where admin_id = p_admin and expires_at < now();
  insert into platform_admin_sessions (admin_id, token_hash, expires_at, ip, user_agent, mfa_ok)
    values (p_admin, p_token_hash, now() + make_interval(mins => least(greatest(p_minutes, 1), 480)), left(p_ip, 64), left(p_ua, 300), p_mfa_ok);
$$;

/**
 * Oturumu bulur. Tam oturum p_idle_minutes boyunca islem yapilmazsa gecersiz olur.
 * Son gorulme dakikada en fazla bir kez guncellenir.
 */
drop function if exists admin_session_find(text);
create function admin_session_find(p_token_hash text, p_idle_minutes int)
returns table (session_id uuid, admin_id uuid, email text, name text, mfa_ok boolean, totp_enabled boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare s record;
begin
  select x.id, x.admin_id, x.mfa_ok, x.last_seen_at into s
  from platform_admin_sessions x
  where x.token_hash = p_token_hash and x.expires_at > now();
  if not found then return; end if;
  if s.mfa_ok and s.last_seen_at < now() - make_interval(mins => p_idle_minutes) then
    delete from platform_admin_sessions where id = s.id;
    return;
  end if;
  if s.last_seen_at < now() - interval '1 minute' then
    update platform_admin_sessions set last_seen_at = now() where id = s.id;
  end if;
  return query select s.id, a.id, a.email::text, a.name, s.mfa_ok, a.totp_enabled_at is not null
    from platform_admins a where a.id = s.admin_id;
end $$;

-- Kod dogrulaninca: yeni jetonla tam oturum (oturum sabitleme saldirisina karsi jeton yenilenir)
create or replace function admin_session_upgrade(p_session uuid, p_new_token_hash text, p_minutes int)
returns void language sql security definer set search_path = public, pg_temp as $$
  update platform_admin_sessions
  set mfa_ok = true, token_hash = p_new_token_hash, last_seen_at = now(),
      expires_at = now() + make_interval(mins => least(greatest(p_minutes, 1), 480))
  where id = p_session and not mfa_ok;
$$;

create or replace function admin_sessions_list(p_admin uuid)
returns table (id uuid, ip text, user_agent text, created_at timestamptz, last_seen_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.ip, s.user_agent, s.created_at, s.last_seen_at
  from platform_admin_sessions s
  where s.admin_id = p_admin and s.mfa_ok and s.expires_at > now()
  order by s.last_seen_at desc
$$;

-- Sadece kendi oturumlarini kapatabilir
create or replace function admin_session_revoke(p_admin uuid, p_session uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from platform_admin_sessions where id = p_session and admin_id = p_admin;
  if not found then return false; end if;
  insert into platform_audit (admin_id, action, target) values (p_admin, 'session.revoke', p_session::text);
  return true;
end $$;

create or replace function admin_sessions_revoke_others(p_admin uuid, p_keep uuid)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from platform_admin_sessions where admin_id = p_admin and id <> p_keep;
  get diagnostics n = row_count;
  insert into platform_audit (admin_id, action, meta) values (p_admin, 'session.revoke_others', jsonb_build_object('n', n));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Iki adimli giris
-- ---------------------------------------------------------------------
create or replace function admin_totp_get(p_admin uuid)
returns table (secret_enc text, enabled boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.totp_secret_enc, a.totp_enabled_at is not null from platform_admins a where a.id = p_admin
$$;

-- Kurulum: sadece henuz etkin degilse yeni gizli anahtar yazilir
create or replace function admin_totp_set_pending(p_admin uuid, p_secret_enc text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update platform_admins set totp_secret_enc = p_secret_enc, totp_last_step = null
    where id = p_admin and totp_enabled_at is null;
  return found;
end $$;

/**
 * Kod adimini (30 sn'lik zaman dilimi) kullanildi olarak isaretler. Ayni ya da daha eski adim
 * tekrar kabul edilmez (calinan kodun tekrar kullanilmasina karsi). p_enable: kurulumu tamamlar.
 */
create or replace function admin_totp_use_step(p_admin uuid, p_step bigint, p_enable boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update platform_admins
  set totp_last_step = p_step,
      totp_enabled_at = case when p_enable then coalesce(totp_enabled_at, now()) else totp_enabled_at end
  where id = p_admin and totp_secret_enc is not null
    and (totp_last_step is null or totp_last_step < p_step)
    and (p_enable or totp_enabled_at is not null);
  if not found then return false; end if;
  if p_enable then
    insert into platform_audit (admin_id, action) values (p_admin, 'mfa.enable');
  end if;
  return true;
end $$;

create or replace function admin_backup_codes_replace(p_admin uuid, p_hashes text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from platform_admin_backup_codes where admin_id = p_admin;
  insert into platform_admin_backup_codes (admin_id, code_hash) select p_admin, h from unnest(p_hashes) h;
  insert into platform_audit (admin_id, action) values (p_admin, 'mfa.backup_codes');
end $$;

create or replace function admin_backup_code_use(p_admin uuid, p_hash text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update platform_admin_backup_codes set used_at = now()
    where id = (select id from platform_admin_backup_codes
                where admin_id = p_admin and code_hash = p_hash and used_at is null limit 1);
  if not found then return false; end if;
  insert into platform_audit (admin_id, action) values (p_admin, 'mfa.backup_used');
  return true;
end $$;

create or replace function admin_backup_codes_left(p_admin uuid)
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from platform_admin_backup_codes where admin_id = p_admin and used_at is null
$$;

-- ---------------------------------------------------------------------
-- Islem gecmisi ve destek islemleri
-- ---------------------------------------------------------------------
create or replace function admin_audit_add(p_admin uuid, p_action text, p_target text, p_meta jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into platform_audit (admin_id, action, target, meta)
  values (p_admin, left(p_action, 64), left(p_target, 200), coalesce(p_meta, '{}'::jsonb));
$$;

create or replace function admin_audit_list(p_limit int)
returns table (created_at timestamptz, action text, target text, meta jsonb, admin_name text, tenant_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.created_at, p.action, p.target, p.meta, a.name, t.name
  from platform_audit p
  left join platform_admins a on a.id = p.admin_id
  left join tenants t on t.id::text = p.target
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 200)
$$;

-- Salon sahibinin e-postasi (sifre sifirlama linki icin)
create or replace function platform_owner(p_tenant uuid)
returns table (email text, name text, tenant_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.email::text, u.name, t.name from users u join tenants t on t.id = u.tenant_id
  where u.tenant_id = p_tenant and u.role = 'owner' order by u.created_at limit 1
$$;

revoke all on function
  admin_session_create(uuid, text, int, text, text, boolean), admin_session_find(text, int),
  admin_session_upgrade(uuid, text, int), admin_sessions_list(uuid), admin_session_revoke(uuid, uuid),
  admin_sessions_revoke_others(uuid, uuid), admin_totp_get(uuid), admin_totp_set_pending(uuid, text),
  admin_totp_use_step(uuid, bigint, boolean), admin_backup_codes_replace(uuid, text[]), admin_backup_code_use(uuid, text),
  admin_backup_codes_left(uuid), admin_audit_add(uuid, text, text, jsonb), admin_audit_list(int), platform_owner(uuid)
from public;
grant execute on function
  admin_session_create(uuid, text, int, text, text, boolean), admin_session_find(text, int),
  admin_session_upgrade(uuid, text, int), admin_sessions_list(uuid), admin_session_revoke(uuid, uuid),
  admin_sessions_revoke_others(uuid, uuid), admin_totp_get(uuid), admin_totp_set_pending(uuid, text),
  admin_totp_use_step(uuid, bigint, boolean), admin_backup_codes_replace(uuid, text[]), admin_backup_code_use(uuid, text),
  admin_backup_codes_left(uuid), admin_audit_add(uuid, text, text, jsonb), admin_audit_list(int), platform_owner(uuid)
to app_user;
