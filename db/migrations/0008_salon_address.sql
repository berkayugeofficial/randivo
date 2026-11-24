-- =====================================================================
-- Salon adresi ve harita baglantisi: online randevu sayfasinda ve musterinin
-- randevu sayfasinda gosterilir (musteri nereye gelecegini bilsin).
-- =====================================================================

alter table tenants
  add column address text check (address is null or char_length(address) <= 300),
  -- Bos ise adresten Google Haritalar aramasi olusturulur
  add column maps_url text check (maps_url is null or (maps_url ~ '^https://' and char_length(maps_url) <= 500));

-- Donus tipi degistigi icin yeniden olusturulur
drop function if exists public_find_tenant(text);
create function public_find_tenant(p_slug text)
returns table (id uuid, name text, timezone text, phone_number text, min_notice_min int, max_days int, address text, maps_url text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.name, t.timezone, t.phone_number, t.online_min_notice_min, t.online_max_days, t.address, t.maps_url
  from tenants t where t.slug = lower(p_slug) and t.online_booking_enabled
$$;

revoke all on function public_find_tenant(text) from public;
grant execute on function public_find_tenant(text) to app_user;
