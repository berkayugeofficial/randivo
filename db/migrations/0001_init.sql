-- =====================================================================
-- Berber SaaS - temel sema
-- Cok kiracili (multi-tenant): her tabloda tenant_id + Row Level Security.
-- Uygulama "app_user" rolu ile baglanir; bu rol RLS'i atlayamaz.
-- Her istek bir transaction icinde app.tenant_id ayarlar.
-- =====================================================================

create extension if not exists btree_gist;
create extension if not exists citext;

-- Aktif kiraciyi okuyan yardimci; ayarlanmamissa NULL doner (=> hicbir satir gorunmez)
create or replace function current_tenant_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

create type user_role as enum ('owner', 'staff');
create type appointment_status as enum ('booked', 'completed', 'cancelled', 'no_show');
create type appointment_source as enum ('panel', 'voice', 'web');

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  timezone text not null default 'Europe/Istanbul',
  -- Sesli asistanin bagli oldugu sanal numara (E.164, or: +908501234567)
  phone_number text unique check (phone_number is null or phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  -- Sesli AI platformunun API anahtarinin SHA-256 ozeti (anahtarin kendisi saklanmaz)
  voice_key_hash text unique,
  slot_step_min int not null default 15 check (slot_step_min in (5, 10, 15, 20, 30, 60)),
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  email citext not null unique,
  name text not null check (length(name) between 1 and 120),
  password_hash text not null,
  role user_role not null default 'staff',
  failed_logins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create index on users (tenant_id);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index on sessions (user_id);

create table staff (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

create table services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  duration_min int not null check (duration_min between 5 and 480),
  price_cents int not null default 0 check (price_cents >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

-- Haftalik calisma saatleri (dakika, yerel saat). weekday: 0=Pazar ... 6=Cumartesi
create table working_hours (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  staff_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_min int not null check (start_min between 0 and 1440),
  end_min int not null check (end_min between 0 and 1440),
  check (end_min > start_min),
  foreign key (tenant_id, staff_id) references staff(tenant_id, id) on delete cascade
);
create index on working_hours (tenant_id, staff_id, weekday);

-- Izin / kapali zamanlar. staff_id NULL ise tum salon kapali.
create table time_off (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  staff_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text check (reason is null or length(reason) <= 200),
  check (ends_at > starts_at),
  foreign key (tenant_id, staff_id) references staff(tenant_id, id) on delete cascade
);
create index on time_off (tenant_id, starts_at);

create table customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (tenant_id, phone),
  unique (tenant_id, id)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  staff_id uuid not null,
  customer_id uuid not null,
  service_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status appointment_status not null default 'booked',
  source appointment_source not null default 'panel',
  notes text check (notes is null or length(notes) <= 1000),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (tenant_id, staff_id) references staff(tenant_id, id),
  foreign key (tenant_id, customer_id) references customers(tenant_id, id),
  foreign key (tenant_id, service_id) references services(tenant_id, id),
  -- CIFT RANDEVU KORUMASI: ayni berberin aktif randevulari cakisamaz (veritabani garantisi)
  constraint appointments_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status = 'booked')
);
create index on appointments (tenant_id, starts_at);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on push_subscriptions (tenant_id);

create table audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on audit_logs (tenant_id, created_at desc);

-- Rate limit sayaclari (kiraciya bagli degil; sadece fonksiyon ile erisilir)
create table rate_limits (
  key text primary key,
  count int not null,
  window_start timestamptz not null
);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['users','sessions','staff','services','working_hours','time_off',
                           'customers','appointments','push_subscriptions','audit_logs']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy tenant_isolation on %I using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id())', t);
  end loop;
end $$;

alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenant_self on tenants using (id = current_tenant_id()) with check (id = current_tenant_id());

-- rate_limits icin politika yok => app_user dogrudan erisemez
alter table rate_limits enable row level security;
alter table rate_limits force row level security;

-- ---------------------------------------------------------------------
-- Yetkiler: app_user en az yetki ile
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from public;
grant usage on schema public to app_user;
grant select, update on tenants to app_user;
grant select, insert, update, delete on users, sessions, staff, services, working_hours, time_off,
  customers, appointments, push_subscriptions to app_user;
-- Denetim kaydi degistirilemez: sadece ekleme ve okuma
grant select, insert on audit_logs to app_user;
grant execute on function current_tenant_id() to app_user;

-- ---------------------------------------------------------------------
-- Kiraci baglami olmadan calismasi gereken islemler icin SECURITY DEFINER fonksiyonlar.
-- Her biri sadece gereken en kucuk veriyi dondurur.
-- ---------------------------------------------------------------------

-- Giris: e-posta ile kullanici bul
create or replace function auth_find_user(p_email text)
returns table (id uuid, tenant_id uuid, password_hash text, failed_logins int, locked_until timestamptz)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.tenant_id, u.password_hash, u.failed_logins, u.locked_until
  from users u where u.email = p_email::citext
$$;

-- Basarisiz/basarili giris kaydi (10 hatali denemede 15 dk kilit)
create or replace function auth_record_login(p_user_id uuid, p_success boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_success then
    update users set failed_logins = 0, locked_until = null where id = p_user_id;
  else
    update users set
      failed_logins = case when failed_logins + 1 >= 10 then 0 else failed_logins + 1 end,
      locked_until = case when failed_logins + 1 >= 10 then now() + interval '15 minutes' else locked_until end
    where id = p_user_id;
  end if;
end $$;

-- Oturum dogrulama: token ozetiyle gecerli oturumu bul
create or replace function auth_find_session(p_token_hash text)
returns table (session_id uuid, user_id uuid, tenant_id uuid, expires_at timestamptz)
language sql security definer set search_path = public, pg_temp as $$
  select s.id, s.user_id, s.tenant_id, s.expires_at
  from sessions s where s.token_hash = p_token_hash and s.expires_at > now()
$$;

-- Yeni salon + sahip hesabi
create or replace function register_tenant(p_name text, p_slug text, p_email text, p_owner_name text, p_password_hash text)
returns table (tenant_id uuid, user_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tenant uuid; v_user uuid; v_staff uuid; d int;
begin
  insert into tenants (name, slug) values (p_name, p_slug) returning id into v_tenant;
  insert into users (tenant_id, email, name, password_hash, role)
    values (v_tenant, p_email, p_owner_name, p_password_hash, 'owner') returning id into v_user;
  -- Varsayilan: sahip ayni zamanda berber, Pzt-Cmt 09:00-20:00
  insert into staff (tenant_id, name) values (v_tenant, p_owner_name) returning id into v_staff;
  for d in 1..6 loop
    insert into working_hours (tenant_id, staff_id, weekday, start_min, end_min)
      values (v_tenant, v_staff, d, 540, 1200);
  end loop;
  return query select v_tenant, v_user;
end $$;

-- Sesli AI: API anahtari ozetinden kiraciyi bul
create or replace function voice_find_tenant(p_key_hash text)
returns table (id uuid, phone_number text, timezone text)
language sql security definer set search_path = public, pg_temp as $$
  select t.id, t.phone_number, t.timezone from tenants t where t.voice_key_hash = p_key_hash
$$;

-- Sabit pencereli rate limit. Limit asildiysa false doner.
create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count int;
begin
  insert into rate_limits as r (key, count, window_start) values (p_key, 1, now())
  on conflict (key) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end $$;

-- Eski rate limit kayitlarini ve suresi dolmus oturumlari temizle
create or replace function housekeeping() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from rate_limits where window_start < now() - interval '1 day';
  delete from sessions where expires_at < now();
$$;

revoke all on function auth_find_user(text), auth_record_login(uuid, boolean), auth_find_session(text),
  register_tenant(text, text, text, text, text), voice_find_tenant(text), rate_limit_hit(text, int, int),
  housekeeping() from public;
grant execute on function auth_find_user(text), auth_record_login(uuid, boolean), auth_find_session(text),
  register_tenant(text, text, text, text, text), voice_find_tenant(text), rate_limit_hit(text, int, int),
  housekeeping() to app_user;

-- ---------------------------------------------------------------------
-- Canli guncelleme: randevu degisince ilgili kiraciya bildirim (LISTEN/NOTIFY)
-- ---------------------------------------------------------------------
create or replace function notify_appointment_change() returns trigger
language plpgsql as $$
begin
  perform pg_notify('appointments', coalesce(new.tenant_id, old.tenant_id)::text);
  return coalesce(new, old);
end $$;

create trigger appointments_notify after insert or update or delete on appointments
for each row execute function notify_appointment_change();
