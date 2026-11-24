-- =====================================================================
-- Hatirlatma aramalarinin guvenilirligi
--  * Gecici hatalarda (ag, platform 5xx/429) artan araliklarla yeniden deneme
--  * Kalici hatalarda (yanlis anahtar, gecersiz numara) bosuna tekrar denememe
--  * "calling" durumunda takili kalan aramalarin temizlenmesi
--  * Sonunda ulasilamayan musteriler icin berbere tek seferlik bildirim
--  * Zamanlayicinin calistigini izlemek icin kalp atisi (heartbeat) kaydi
-- =====================================================================

alter table appointments
  -- Bir sonraki deneme ne zaman yapilabilir. 'infinity' => bir daha denenmez (kalici hata).
  add column reminder_next_at timestamptz,
  -- Arama hic baslatilamadan alinan gecici hata sayisi (musteri aranmadigi icin deneme sayilmaz)
  add column reminder_errors int not null default 0,
  -- Berbere "ulasilamadi" bildirimi gonderildi mi (tekrar gondermemek icin)
  add column reminder_alerted_at timestamptz;

-- Zamanlanmis gorevlerin son calisma bilgisi (kiraciya bagli degil; sadece fonksiyonlarla erisilir)
create table job_heartbeats (
  name text primary key check (length(name) <= 50),
  last_run_at timestamptz not null,
  last_ok_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 300),
  last_result jsonb not null default '{}'
);
alter table job_heartbeats enable row level security;
alter table job_heartbeats force row level security;

create or replace function job_heartbeat_record(p_name text, p_ok boolean, p_result jsonb, p_error text)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into job_heartbeats as h (name, last_run_at, last_ok_at, last_error, last_result)
  values (p_name, now(), case when p_ok then now() end, case when p_ok then null else left(p_error, 300) end, coalesce(p_result, '{}'))
  on conflict (name) do update set
    last_run_at = now(),
    last_ok_at = case when p_ok then now() else h.last_ok_at end,
    last_error = case when p_ok then null else left(p_error, 300) end,
    last_result = coalesce(p_result, '{}');
$$;

-- Zamanlayici durumu + hatirlatmasi acik salon sayisi (izleme ve panel uyarisi icin; hassas veri yok)
create or replace function job_heartbeat_get(p_name text)
returns table (last_run_at timestamptz, last_ok_at timestamptz, last_error text, reminder_tenants int)
language sql stable security definer set search_path = public, pg_temp as $$
  select h.last_run_at, h.last_ok_at, h.last_error,
         (select count(*)::int from tenants t where t.reminder_enabled)
  from (select 1) one
  left join job_heartbeats h on h.name = p_name
$$;

/**
 * "calling" durumunda 30 dakikadan uzun kalan aramalar: platformun arama sonu raporu gelmedi.
 * Ulasilamadi say; normal yeniden deneme kurallari uygulanir.
 */
create or replace function reminder_sweep_stuck()
returns int language sql security definer set search_path = public, pg_temp as $$
  with s as (
    update appointments
    set reminder_status = 'no_answer', reminder_next_at = now() + interval '15 minutes'
    where reminder_status = 'calling' and reminder_last_at < now() - interval '30 minutes'
    returning 1
  )
  select count(*)::int from s
$$;

/**
 * Zamani gelen hatirlatmalari atomik olarak "calling" durumuna alir ve dondurur (onceki surumun yerine).
 * Yeniden deneme: en fazla 2 gercek arama, en fazla 5 gecici hata; reminder_next_at gelmeden denenmez.
 */
-- Donus tipi degistigi icin (errors kolonu) once kaldirilir
drop function reminder_claim(int);
create function reminder_claim(p_limit int)
returns table (
  appointment_id uuid, tenant_id uuid, starts_at timestamptz, customer_name text, customer_phone text,
  service_name text, staff_name text, salon_name text, timezone text,
  api_key_enc text, assistant_id text, phone_number_id text, errors int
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
        or (a.reminder_status in ('no_answer', 'failed')
            and a.reminder_attempts < 2 and a.reminder_errors < 5
            and coalesce(a.reminder_next_at, a.reminder_last_at + interval '45 minutes') <= now())
      )
    order by a.starts_at
    limit least(greatest(p_limit, 1), 100)
    for update of a skip locked
  ), claimed as (
    update appointments a
    set reminder_status = 'calling', reminder_attempts = a.reminder_attempts + 1, reminder_last_at = now(),
        reminder_call_id = null, reminder_next_at = null
    from due where a.id = due.id
    returning a.*
  )
  select cl.id, cl.tenant_id, cl.starts_at, c.name, c.phone, s.name, st.name, t.name, t.timezone,
         t.outbound_api_key_enc, t.outbound_assistant_id, t.outbound_phone_number_id, cl.reminder_errors
  from claimed cl
  join tenants t on t.id = cl.tenant_id
  join customers c on c.id = cl.customer_id
  join services s on s.id = cl.service_id
  join staff st on st.id = cl.staff_id
$$;

/**
 * Hatirlatmasi kesin olarak basarisiz olan (deneme hakki bitti ya da randevudan once tekrar denenemeyecek)
 * aktif randevulari bir kez dondurur ve isaretler. Berbere "musteriye ulasilamadi" bildirimi icin.
 */
create or replace function reminder_take_unreachable(p_limit int)
returns table (appointment_id uuid, tenant_id uuid, starts_at timestamptz, customer_name text, timezone text, reminder_status text)
language sql security definer set search_path = public, pg_temp as $$
  with fin as (
    select a.id
    from appointments a
    where a.status = 'booked'
      and a.starts_at > now()
      and a.reminder_status in ('no_answer', 'failed')
      and a.reminder_alerted_at is null
      and (
        a.reminder_attempts >= 2
        or a.reminder_errors >= 5
        or coalesce(a.reminder_next_at, a.reminder_last_at + interval '45 minutes') > a.starts_at - interval '30 minutes'
      )
    order by a.starts_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ), marked as (
    update appointments a set reminder_alerted_at = now() from fin where a.id = fin.id returning a.*
  )
  select m.id, m.tenant_id, m.starts_at, c.name, t.timezone, m.reminder_status
  from marked m
  join customers c on c.id = m.customer_id
  join tenants t on t.id = m.tenant_id
$$;

revoke all on function job_heartbeat_record(text, boolean, jsonb, text), job_heartbeat_get(text),
  reminder_sweep_stuck(), reminder_take_unreachable(int), reminder_claim(int) from public;
grant execute on function job_heartbeat_record(text, boolean, jsonb, text), job_heartbeat_get(text),
  reminder_sweep_stuck(), reminder_take_unreachable(int), reminder_claim(int) to app_user;
