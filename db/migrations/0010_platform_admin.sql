-- =====================================================================
-- Yazilim yonetici paneli (platform)
--  * Salon durumu: pending (onay bekliyor) / active / suspended (askida)
--  * Davet linki: yeni salon sadece yoneticinin urettigi tek kullanimlik linkle acilir
--  * Yonetici hesaplari ve oturumlari (salon kullanicilarindan tamamen ayri)
--  * Sistem hata kayitlari (ayni hata tek satirda toplanir, sayaci artar)
-- Platform tablolarina uygulama rolu dogrudan erisemez (RLS zorunlu, politika yok);
-- sadece asagidaki SECURITY DEFINER fonksiyonlarla.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Salon durumu
-- ---------------------------------------------------------------------
-- Varsayilan 'active': mevcut salonlar ve test/seed etkilenmez. Davetle acilan salon 'pending' baslar.
alter table tenants add column status text not null default 'active'
  check (status in ('pending', 'active', 'suspended'));
alter table tenants add column status_changed_at timestamptz;
alter table tenants add column status_note text check (char_length(status_note) <= 300);

-- Salon kendi durumunu degistiremez (tenant_self politikasi satiri guncellemeye izin verir).
-- Durum sadece platform fonksiyonlariyla (sahibi migration rolu) degisir.
create or replace function tenants_guard_status() returns trigger language plpgsql as $$
begin
  if (new.status is distinct from old.status or new.status_note is distinct from old.status_note)
     and current_user = 'app_user' then
    raise exception 'salon durumu sadece yonetici tarafindan degistirilebilir' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tenants_guard_status before update on tenants
for each row execute function tenants_guard_status();

-- ---------------------------------------------------------------------
-- Yoneticiler
-- ---------------------------------------------------------------------
create table platform_admins (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  name text not null check (char_length(name) between 1 and 120),
  password_hash text not null,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
create table platform_admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references platform_admins(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index on platform_admin_sessions (admin_id);

-- Yonetici islemleri (giris denemeleri, onay, askiya alma, davet) degistirilemez kayit
create table platform_audit (
  id bigint generated always as identity primary key,
  admin_id uuid references platform_admins(id) on delete set null,
  action text not null,
  target text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on platform_audit (created_at desc);

-- ---------------------------------------------------------------------
-- Davetler
-- ---------------------------------------------------------------------
create table platform_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  note text check (char_length(note) <= 120),
  created_by uuid references platform_admins(id) on delete set null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_tenant_id uuid references tenants(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Sistem hata kayitlari
-- ---------------------------------------------------------------------
create table system_logs (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null,
  level text not null check (level in ('critical', 'error', 'warning')),
  code text not null check (char_length(code) <= 64),
  source text not null check (char_length(source) <= 64),
  message text not null check (char_length(message) <= 500),
  detail jsonb not null default '{}',
  tenant_id uuid references tenants(id) on delete cascade,
  count int not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references platform_admins(id) on delete set null
);
-- Ayni hata cozulene kadar tek satir
create unique index system_logs_open_fingerprint on system_logs (fingerprint) where resolved_at is null;
create index on system_logs (last_seen_at desc);
create index on system_logs (tenant_id) where resolved_at is null;

alter table platform_admins enable row level security;
alter table platform_admins force row level security;
alter table platform_admin_sessions enable row level security;
alter table platform_admin_sessions force row level security;
alter table platform_audit enable row level security;
alter table platform_audit force row level security;
alter table platform_invites enable row level security;
alter table platform_invites force row level security;
alter table system_logs enable row level security;
alter table system_logs force row level security;

-- =====================================================================
-- Yonetici girisi
-- =====================================================================
create or replace function admin_find(p_email text)
returns table (id uuid, name text, password_hash text, locked_until timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.name, a.password_hash, a.locked_until from platform_admins a where a.email = p_email
$$;

-- 5 hatali denemede 15 dakika kilit
create or replace function admin_record_login(p_admin uuid, p_ok boolean, p_ip text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_ok then
    update platform_admins set failed_logins = 0, locked_until = null, last_login_at = now() where id = p_admin;
  else
    update platform_admins set
      failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
      locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else locked_until end
    where id = p_admin;
  end if;
  insert into platform_audit (admin_id, action, meta)
    values (p_admin, case when p_ok then 'login.ok' else 'login.fail' end, jsonb_build_object('ip', left(p_ip, 64)));
end $$;

create or replace function admin_session_create(p_admin uuid, p_token_hash text, p_hours int, p_ip text, p_ua text)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from platform_admin_sessions where admin_id = p_admin and expires_at < now();
  insert into platform_admin_sessions (admin_id, token_hash, expires_at, ip, user_agent)
    values (p_admin, p_token_hash, now() + make_interval(hours => least(greatest(p_hours, 1), 24)), left(p_ip, 64), left(p_ua, 300));
$$;

create or replace function admin_session_find(p_token_hash text)
returns table (session_id uuid, admin_id uuid, email text, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, a.id, a.email::text, a.name
  from platform_admin_sessions s join platform_admins a on a.id = s.admin_id
  where s.token_hash = p_token_hash and s.expires_at > now()
$$;

create or replace function admin_session_delete(p_session uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from platform_admin_sessions where id = p_session;
$$;

-- Yeni salon basvurusu ve kritik hata e-postalari icin
create or replace function platform_admin_emails()
returns table (email text, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.email::text, a.name from platform_admins a order by a.created_at
$$;

-- =====================================================================
-- Davetler
-- =====================================================================
create or replace function platform_invite_create(p_admin uuid, p_token_hash text, p_note text, p_hours int)
returns table (id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_exp timestamptz;
begin
  insert into platform_invites (token_hash, note, created_by, expires_at)
    values (p_token_hash, nullif(left(trim(p_note), 120), ''), p_admin, now() + make_interval(hours => least(greatest(p_hours, 1), 720)))
    returning platform_invites.id, platform_invites.expires_at into v_id, v_exp;
  insert into platform_audit (admin_id, action, target, meta)
    values (p_admin, 'invite.create', v_id::text, jsonb_build_object('note', left(p_note, 120)));
  return query select v_id, v_exp;
end $$;

create or replace function platform_invites_list(p_limit int)
returns table (id uuid, note text, created_at timestamptz, expires_at timestamptz, used_at timestamptz,
               revoked_at timestamptz, tenant_name text, admin_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, i.note, i.created_at, i.expires_at, i.used_at, i.revoked_at, t.name, a.name
  from platform_invites i
  left join tenants t on t.id = i.used_tenant_id
  left join platform_admins a on a.id = i.created_by
  order by i.created_at desc
  limit least(greatest(p_limit, 1), 500)
$$;

create or replace function platform_invite_revoke(p_admin uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update platform_invites set revoked_at = now()
    where id = p_id and used_at is null and revoked_at is null;
  if not found then return false; end if;
  insert into platform_audit (admin_id, action, target) values (p_admin, 'invite.revoke', p_id::text);
  return true;
end $$;

-- Kayit sayfasi: davet gecerli mi (kullanilmamis, iptal edilmemis, suresi dolmamis)
create or replace function invite_check(p_token_hash text)
returns table (id uuid, note text, expires_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, i.note, i.expires_at from platform_invites i
  where i.token_hash = p_token_hash and i.used_at is null and i.revoked_at is null and i.expires_at > now()
$$;

/**
 * Davetle salon acar. Davet tek kullanimliktir (satir kilitlenir; ayni anda iki kayit olamaz).
 * Salon 'pending' baslar: yonetici onaylayana kadar panel kilitli, online sayfa kapali.
 * Gecersiz davet: SQLSTATE IV001. E-posta/kisa ad cakismasi: 23505 (davet harcanmaz).
 */
create or replace function register_tenant_with_invite(
  p_token_hash text, p_name text, p_slug text, p_email text, p_owner_name text, p_password_hash text)
returns table (tenant_id uuid, user_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_inv uuid; r record;
begin
  select i.id into v_inv from platform_invites i
    where i.token_hash = p_token_hash and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    for update;
  if not found then
    raise exception 'davet gecersiz' using errcode = 'IV001';
  end if;
  select * into r from register_tenant(p_name, p_slug, p_email, p_owner_name, p_password_hash);
  update tenants set status = 'pending', status_changed_at = now() where id = r.tenant_id;
  update platform_invites set used_at = now(), used_tenant_id = r.tenant_id where id = v_inv;
  return query select r.tenant_id, r.user_id;
end $$;

-- =====================================================================
-- Salonlar
-- =====================================================================
create or replace function platform_tenants()
returns table (
  id uuid, name text, slug text, status text, status_note text, created_at timestamptz, status_changed_at timestamptz,
  owner_name text, owner_email text, owner_verified boolean,
  staff_active int, services_active int, hours_rows int,
  online_booking boolean, sms_enabled boolean, has_phone boolean, voice_enabled boolean,
  appts_7d int, upcoming int, sms_sent_7d int, sms_failed_7d int, last_login_at timestamptz,
  open_critical int, open_error int, open_warning int
)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, t.slug, t.status, t.status_note, t.created_at, t.status_changed_at,
    o.name, o.email::text, o.email_verified_at is not null,
    (select count(*)::int from staff s where s.tenant_id = t.id and s.active),
    (select count(*)::int from services v where v.tenant_id = t.id and v.active),
    (select count(*)::int from working_hours w join staff s on s.id = w.staff_id and s.active where w.tenant_id = t.id),
    t.online_booking_enabled, t.sms_reminder_enabled, t.phone_number is not null, t.voice_key_hash is not null,
    (select count(*)::int from appointments a where a.tenant_id = t.id and a.created_at >= now() - interval '7 days'),
    (select count(*)::int from appointments a where a.tenant_id = t.id and a.status = 'booked' and a.starts_at > now()),
    (select count(*)::int from appointments a
       where a.tenant_id = t.id and a.sms_status = 'sent' and a.sms_last_at >= now() - interval '7 days'),
    (select count(*)::int from appointments a
       where a.tenant_id = t.id and a.sms_status = 'failed' and a.sms_next_at = 'infinity'
         and a.sms_last_at >= now() - interval '7 days'),
    (select max(x.created_at) from sessions x where x.tenant_id = t.id),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'critical'),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'error'),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'warning')
  from tenants t
  left join lateral (
    select u.name, u.email, u.email_verified_at from users u
    where u.tenant_id = t.id and u.role = 'owner' order by u.created_at limit 1
  ) o on true
  order by case t.status when 'pending' then 0 when 'suspended' then 1 else 2 end, t.created_at desc
$$;

/**
 * Onay / askiya alma / yeniden acma. Salon sahibine e-posta icin bilgileri dondurur.
 * Hem platform hem salon denetim kaydina yazar.
 */
create or replace function platform_set_tenant_status(p_admin uuid, p_tenant uuid, p_status text, p_note text)
returns table (tenant_name text, slug text, owner_email text, owner_name text, old_status text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old text; v_name text; v_slug text;
begin
  if p_status not in ('active', 'suspended') then
    raise exception 'gecersiz durum' using errcode = '22023';
  end if;
  select t.status, t.name, t.slug into v_old, v_name, v_slug from tenants t where t.id = p_tenant for update;
  if not found then return; end if;
  update tenants set status = p_status, status_changed_at = now(),
    status_note = case when p_status = 'suspended' then nullif(left(trim(p_note), 300), '') else null end
    where id = p_tenant;
  insert into platform_audit (admin_id, action, target, meta)
    values (p_admin, 'tenant.' || p_status, p_tenant::text, jsonb_build_object('old', v_old));
  insert into audit_logs (tenant_id, action, entity, entity_id, meta)
    values (p_tenant, 'platform.' || p_status, 'tenant', p_tenant::text, jsonb_build_object('old', v_old));
  return query
    select v_name, v_slug, u.email::text, u.name, v_old
    from users u where u.tenant_id = p_tenant and u.role = 'owner' order by u.created_at limit 1;
end $$;

create or replace function platform_overview()
returns table (
  tenants_active int, tenants_pending int, tenants_suspended int, users_total int,
  appts_today int, appts_7d int, invites_open int, logs_critical int, logs_error int, logs_warning int
)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    (select count(*)::int from tenants where status = 'active'),
    (select count(*)::int from tenants where status = 'pending'),
    (select count(*)::int from tenants where status = 'suspended'),
    (select count(*)::int from users),
    (select count(*)::int from appointments a join tenants t on t.id = a.tenant_id
       where a.status <> 'cancelled' and (a.starts_at at time zone t.timezone)::date = (now() at time zone t.timezone)::date),
    (select count(*)::int from appointments where created_at >= now() - interval '7 days'),
    (select count(*)::int from platform_invites where used_at is null and revoked_at is null and expires_at > now()),
    (select count(*)::int from system_logs where resolved_at is null and level = 'critical'),
    (select count(*)::int from system_logs where resolved_at is null and level = 'error'),
    (select count(*)::int from system_logs where resolved_at is null and level = 'warning')
$$;

-- =====================================================================
-- Hata kayitlari
-- =====================================================================
/**
 * Hata kaydeder. Ayni (kod, kaynak, salon) cozulene kadar tek satirdir: sayac artar, son mesaj guncellenir.
 * is_new: bu hata ilk kez mi goruldu (kritik hatalarda yoneticiye e-posta icin).
 */
create or replace function system_log_record(
  p_level text, p_code text, p_source text, p_message text, p_detail jsonb, p_tenant uuid, p_count int)
returns table (id uuid, is_new boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_detail jsonb := coalesce(p_detail, '{}'::jsonb);
begin
  if p_level not in ('critical', 'error', 'warning') then p_level := 'error'; end if;
  if pg_column_size(v_detail) > 4000 then v_detail := jsonb_build_object('kesildi', true); end if;
  -- Silinmis salona ait kayit hata vermesin
  if p_tenant is not null and not exists (select 1 from tenants where tenants.id = p_tenant) then p_tenant := null; end if;
  return query
  insert into system_logs as l (fingerprint, level, code, source, message, detail, tenant_id, count)
  values (
    md5(left(p_code, 64) || '|' || left(p_source, 64) || '|' || coalesce(p_tenant::text, '')),
    p_level, left(p_code, 64), left(p_source, 64), left(coalesce(p_message, ''), 500), v_detail, p_tenant,
    least(greatest(coalesce(p_count, 1), 1), 100000)
  )
  on conflict (fingerprint) where resolved_at is null do update
    set count = l.count + excluded.count, last_seen_at = now(), message = excluded.message,
        detail = excluded.detail, level = excluded.level
  returning l.id, (xmax = 0);
end $$;

create or replace function platform_logs(p_resolved boolean, p_limit int)
returns table (
  id uuid, level text, code text, source text, message text, detail jsonb, tenant_id uuid, tenant_name text,
  count int, first_seen_at timestamptz, last_seen_at timestamptz, resolved_at timestamptz, resolved_by_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.level, l.code, l.source, l.message, l.detail, l.tenant_id, t.name, l.count,
         l.first_seen_at, l.last_seen_at, l.resolved_at, a.name
  from system_logs l
  left join tenants t on t.id = l.tenant_id
  left join platform_admins a on a.id = l.resolved_by
  where (l.resolved_at is not null) = p_resolved
  order by case l.level when 'critical' then 0 when 'error' then 1 else 2 end, l.last_seen_at desc
  limit least(greatest(p_limit, 1), 500)
$$;

create or replace function platform_log_resolve(p_admin uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update system_logs set resolved_at = now(), resolved_by = p_admin where id = p_id and resolved_at is null;
  if not found then return false; end if;
  insert into platform_audit (admin_id, action, target) values (p_admin, 'log.resolve', p_id::text);
  return true;
end $$;

-- =====================================================================
-- Kapali/askidaki salon disariya hizmet vermez
-- =====================================================================
drop function if exists public_find_tenant(text);
create function public_find_tenant(p_slug text)
returns table (id uuid, name text, timezone text, phone_number text, min_notice_min int, max_days int, address text, maps_url text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, t.timezone, t.phone_number, t.online_min_notice_min, t.online_max_days, t.address, t.maps_url
  from tenants t where t.slug = lower(p_slug) and t.online_booking_enabled and t.status = 'active'
$$;

create or replace function voice_find_tenant(p_key_hash text)
returns table (id uuid, phone_number text, timezone text)
language sql security definer set search_path = public, pg_temp as $$
  select t.id, t.phone_number, t.timezone from tenants t where t.voice_key_hash = p_key_hash and t.status = 'active'
$$;

-- Askidaki salonun musterilerine hatirlatma SMS'i gitmez
create or replace function sms_claim(p_limit int)
returns table (
  appointment_id uuid, tenant_id uuid, starts_at timestamptz, customer_name text, customer_phone text,
  service_name text, salon_name text, timezone text, attempts int
)
language sql security definer set search_path = public, pg_temp as $$
  with due as (
    select a.id
    from appointments a
    join tenants t on t.id = a.tenant_id
    join customers c on c.id = a.customer_id
    where a.status = 'booked'
      and t.status = 'active'
      and t.sms_reminder_enabled
      and a.starts_at > now() + interval '30 minutes'
      and a.starts_at <= now() + make_interval(hours => t.reminder_hours_before)
      and a.created_at < a.starts_at - make_interval(hours => t.reminder_hours_before)
      and a.wa_reminded_at is null
      and a.confirmed_at is null
      and not c.reminder_opt_out
      and c.phone not like '+99%'
      and (extract(hour from now() at time zone t.timezone) * 60 + extract(minute from now() at time zone t.timezone))
          between t.reminder_window_start_min and t.reminder_window_end_min
      and (
        a.sms_status is null
        or (a.sms_status = 'failed' and a.sms_attempts < 4 and coalesce(a.sms_next_at, 'infinity') <= now())
      )
      and (select count(*) from appointments s
           where s.tenant_id = t.id and s.sms_status = 'sent' and s.sms_last_at >= date_trunc('month', now())) < t.sms_monthly_limit
    order by a.starts_at
    limit least(greatest(p_limit, 1), 200)
    for update of a skip locked
  ), claimed as (
    update appointments a
    set sms_status = 'sending', sms_attempts = a.sms_attempts + 1, sms_last_at = now(), sms_next_at = null
    from due where a.id = due.id
    returning a.*
  )
  select cl.id, cl.tenant_id, cl.starts_at, c.name, c.phone, s.name, t.name, t.timezone, cl.sms_attempts
  from claimed cl
  join tenants t on t.id = cl.tenant_id
  join customers c on c.id = cl.customer_id
  join services s on s.id = cl.service_id
$$;

-- Temizlik: suresi dolmus yonetici oturumlari, eski davetler ve cozulmus hata kayitlari
create or replace function housekeeping() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from rate_limits where window_start < now() - interval '1 day';
  delete from sessions where expires_at < now();
  delete from password_resets where created_at < now() - interval '7 days';
  delete from email_verifications where created_at < now() - interval '7 days';
  delete from platform_admin_sessions where expires_at < now();
  delete from platform_invites where coalesce(used_at, revoked_at, expires_at) < now() - interval '90 days';
  delete from system_logs where resolved_at < now() - interval '30 days';
  delete from system_logs where resolved_at is null and last_seen_at < now() - interval '90 days';
$$;

revoke all on function
  admin_find(text), admin_record_login(uuid, boolean, text), admin_session_create(uuid, text, int, text, text),
  admin_session_find(text), admin_session_delete(uuid), platform_admin_emails(),
  platform_invite_create(uuid, text, text, int), platform_invites_list(int), platform_invite_revoke(uuid, uuid),
  invite_check(text), register_tenant_with_invite(text, text, text, text, text, text),
  platform_tenants(), platform_set_tenant_status(uuid, uuid, text, text), platform_overview(),
  system_log_record(text, text, text, text, jsonb, uuid, int), platform_logs(boolean, int), platform_log_resolve(uuid, uuid),
  public_find_tenant(text)
from public;
grant execute on function
  admin_find(text), admin_record_login(uuid, boolean, text), admin_session_create(uuid, text, int, text, text),
  admin_session_find(text), admin_session_delete(uuid), platform_admin_emails(),
  platform_invite_create(uuid, text, text, int), platform_invites_list(int), platform_invite_revoke(uuid, uuid),
  invite_check(text), register_tenant_with_invite(text, text, text, text, text, text),
  platform_tenants(), platform_set_tenant_status(uuid, uuid, text, text), platform_overview(),
  system_log_record(text, text, text, text, jsonb, uuid, int), platform_logs(boolean, int), platform_log_resolve(uuid, uuid),
  public_find_tenant(text)
to app_user;
