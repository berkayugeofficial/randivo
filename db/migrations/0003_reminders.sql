-- =====================================================================
-- Randevu hatirlatma aramalari (yapay zeka musteriyi arar)
-- =====================================================================

-- Salon ayarlari
alter table tenants
  add column reminder_enabled boolean not null default false,
  -- Randevudan kac saat once aransin
  add column reminder_hours_before int not null default 24 check (reminder_hours_before between 1 and 72),
  -- Arama yapilabilecek saat araligi (yerel saat, dakika). Gece/erken saatte aranmaz.
  add column reminder_window_start_min int not null default 600 check (reminder_window_start_min between 0 and 1440),
  add column reminder_window_end_min int not null default 1200 check (reminder_window_end_min between 0 and 1440),
  -- Sesli AI platformu (giden arama). API anahtari uygulama anahtariyla sifreli saklanir (AES-256-GCM).
  add column outbound_api_key_enc text,
  add column outbound_assistant_id text check (outbound_assistant_id is null or length(outbound_assistant_id) <= 100),
  add column outbound_phone_number_id text check (outbound_phone_number_id is null or length(outbound_phone_number_id) <= 100),
  add constraint reminder_window_valid check (reminder_window_end_min > reminder_window_start_min);

-- Musteri "beni arama" dediyse hatirlatma aramasi yapilmaz
alter table customers add column reminder_opt_out boolean not null default false;

-- Randevu bazinda hatirlatma durumu
alter table appointments
  add column reminder_status text check (reminder_status in
    ('calling', 'reached', 'confirmed', 'cancelled', 'no_answer', 'failed', 'opted_out')),
  add column reminder_attempts int not null default 0,
  add column reminder_last_at timestamptz,
  add column reminder_call_id text check (reminder_call_id is null or length(reminder_call_id) <= 100),
  add column confirmed_at timestamptz;
create index appointments_reminder_due on appointments (starts_at) where status = 'booked';
create index appointments_reminder_call on appointments (reminder_call_id) where reminder_call_id is not null;

/**
 * Zamani gelen hatirlatmalari atomik olarak "calling" durumuna alir ve dondurur.
 * Ayni randevu iki kez aranmaz (FOR UPDATE SKIP LOCKED). Tum salonlar icin calisir;
 * sadece arama icin gereken en az veriyi dondurur.
 *
 * Kosullar:
 *  - salon hatirlatmayi acmis ve giden arama ayarlari tamam
 *  - randevu aktif, baslangica (hours_before) saatten az kalmis, en az 30 dk var
 *  - randevu hatirlatma penceresi acilmadan once alinmis (yeni alinan randevu icin aranmaz)
 *  - salonun yerel saati arama araliginda
 *  - musteri aranmak istemedigini soylememis
 *  - hic aranmamis ya da ulasilamamis (en fazla 2 deneme, 45 dk arayla);
 *    "calling" durumunda 30 dk takili kalanlar da tekrar denenir
 */
create or replace function reminder_claim(p_limit int)
returns table (
  appointment_id uuid, tenant_id uuid, starts_at timestamptz, customer_name text, customer_phone text,
  service_name text, staff_name text, salon_name text, timezone text,
  api_key_enc text, assistant_id text, phone_number_id text
)
language sql security definer set search_path = public, pg_temp as $$
  with due as (
    select a.id
    from appointments a
    join tenants t on t.id = a.tenant_id
    join customers c on c.id = a.customer_id
    where a.status = 'booked'
      and t.reminder_enabled
      and t.outbound_api_key_enc is not null and t.outbound_assistant_id is not null and t.outbound_phone_number_id is not null
      and a.starts_at > now() + interval '30 minutes'
      and a.starts_at <= now() + make_interval(hours => t.reminder_hours_before)
      and a.created_at < a.starts_at - make_interval(hours => t.reminder_hours_before)
      and not c.reminder_opt_out
      and c.phone not like '+99%'
      and (extract(hour from now() at time zone t.timezone) * 60 + extract(minute from now() at time zone t.timezone))
          between t.reminder_window_start_min and t.reminder_window_end_min
      and (
        a.reminder_status is null
        or (a.reminder_status in ('no_answer', 'failed') and a.reminder_attempts < 2 and a.reminder_last_at < now() - interval '45 minutes')
        or (a.reminder_status = 'calling' and a.reminder_attempts < 2 and a.reminder_last_at < now() - interval '30 minutes')
      )
    order by a.starts_at
    limit least(greatest(p_limit, 1), 100)
    for update of a skip locked
  ), claimed as (
    update appointments a
    set reminder_status = 'calling', reminder_attempts = a.reminder_attempts + 1, reminder_last_at = now(), reminder_call_id = null
    from due where a.id = due.id
    returning a.*
  )
  select cl.id, cl.tenant_id, cl.starts_at, c.name, c.phone, s.name, st.name, t.name, t.timezone,
         t.outbound_api_key_enc, t.outbound_assistant_id, t.outbound_phone_number_id
  from claimed cl
  join tenants t on t.id = cl.tenant_id
  join customers c on c.id = cl.customer_id
  join services s on s.id = cl.service_id
  join staff st on st.id = cl.staff_id
$$;

revoke all on function reminder_claim(int) from public;
grant execute on function reminder_claim(int) to app_user;
