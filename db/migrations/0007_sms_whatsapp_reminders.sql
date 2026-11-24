-- =====================================================================
-- SMS ve WhatsApp ile randevu hatirlatma (yapay zeka aramasina gore cok daha ucuz)
--  * Otomatik SMS: zamanlayici, ayarlanan sure kala musteriye kisa bir SMS ve randevu baglantisi gonderir
--  * WhatsApp: berber panelden hazir mesajla gonderir; gonderildi olarak isaretlenir (otomatik SMS atlanir)
-- Zaman ayarlari (kac saat once, hangi saatler arasi) mevcut hatirlatma ayarlarindan okunur.
-- =====================================================================

alter table tenants
  add column sms_reminder_enabled boolean not null default false,
  -- Maliyet korumasi: salon basina ayda en fazla bu kadar hatirlatma SMS'i
  add column sms_monthly_limit int not null default 300 check (sms_monthly_limit between 0 and 100000);

alter table appointments
  add column sms_status text check (sms_status in ('sending', 'sent', 'failed')),
  add column sms_attempts int not null default 0,
  add column sms_last_at timestamptz,
  -- Bir sonraki deneme; 'infinity' => tekrar denenmez
  add column sms_next_at timestamptz,
  -- Berber WhatsApp'tan hatirlatma gonderdi (elle)
  add column wa_reminded_at timestamptz;
create index appointments_sms_sent on appointments (tenant_id, sms_last_at) where sms_status = 'sent';

/**
 * Zamani gelen SMS hatirlatmalarini atomik olarak "sending" durumuna alir.
 * Ayni randevuya iki kez SMS gitmez (FOR UPDATE SKIP LOCKED + durum).
 */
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
      and t.sms_reminder_enabled
      and a.starts_at > now() + interval '30 minutes'
      and a.starts_at <= now() + make_interval(hours => t.reminder_hours_before)
      -- Hatirlatma suresi icinde alinan randevuya hatirlatma gonderilmez (musteri zaten yeni aldi)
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
      -- Aylik kota (yaklasik: ayni turda secilenler sayilmaz)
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

/**
 * 15 dakikadan uzun "sending" kalan SMS: gonderilip gonderilmedigi bilinmiyor.
 * Musteriye iki kez SMS gitmesin diye tekrar denenmez.
 */
create or replace function sms_sweep_stuck()
returns int language sql security definer set search_path = public, pg_temp as $$
  with s as (
    update appointments set sms_status = 'failed', sms_next_at = 'infinity'
    where sms_status = 'sending' and sms_last_at < now() - interval '15 minutes'
    returning 1
  )
  select count(*)::int from s
$$;

-- Imzali musteri baglantisi (/r/...) icin: imza uygulamada dogrulandiktan sonra randevunun salonunu bulur
create or replace function public_find_appointment(p_id uuid)
returns table (appointment_id uuid, tenant_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.tenant_id from appointments a where a.id = p_id
$$;

-- Izleme: hatirlatmasi (arama veya SMS) acik salon sayisi
create or replace function job_heartbeat_get(p_name text)
returns table (last_run_at timestamptz, last_ok_at timestamptz, last_error text, reminder_tenants int)
language sql stable security definer set search_path = public, pg_temp as $$
  select h.last_run_at, h.last_ok_at, h.last_error,
         (select count(*)::int from tenants t where t.reminder_enabled or t.sms_reminder_enabled)
  from (select 1) one
  left join job_heartbeats h on h.name = p_name
$$;

revoke all on function sms_claim(int), sms_sweep_stuck(), public_find_appointment(uuid) from public;
grant execute on function sms_claim(int), sms_sweep_stuck(), public_find_appointment(uuid) to app_user;
