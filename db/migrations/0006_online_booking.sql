-- =====================================================================
-- Musteriye acik online randevu sayfasi (/s/<salon-kisa-adi>)
-- Musteri giris yapmadan hizmet, berber ve bos saat secip randevu alir; randevusunu tek kullanimlik
-- olmayan gizli bir baglantiyla (/randevum/<token>) gorup iptal edebilir.
-- =====================================================================

alter table tenants
  add column online_booking_enabled boolean not null default false,
  -- Randevu en az kac dakika onceden alinabilir
  add column online_min_notice_min int not null default 60 check (online_min_notice_min between 0 and 2880),
  -- Kac gun ileriye randevu alinabilir
  add column online_max_days int not null default 21 check (online_max_days between 1 and 90);

-- Musterinin randevusunu yonetme baglantisi (sadece SHA-256 ozeti saklanir)
alter table appointments add column manage_token_hash text unique;

-- Kisa addan salonu bul: sadece online randevu aciksa ve sadece sayfada gosterilecek alanlar
create or replace function public_find_tenant(p_slug text)
returns table (id uuid, name text, timezone text, phone_number text, min_notice_min int, max_days int)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, t.timezone, t.phone_number, t.online_min_notice_min, t.online_max_days
  from tenants t where t.slug = lower(p_slug) and t.online_booking_enabled
$$;

-- Yonetme baglantisindan randevu + salon (online randevu sonradan kapatilsa da musteri randevusunu gorebilir)
create or replace function public_find_booking(p_token_hash text)
returns table (appointment_id uuid, tenant_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.tenant_id from appointments a where a.manage_token_hash = p_token_hash
$$;

revoke all on function public_find_tenant(text), public_find_booking(text) from public;
grant execute on function public_find_tenant(text), public_find_booking(text) to app_user;
