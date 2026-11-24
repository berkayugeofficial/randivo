-- =====================================================================
--  * Kullanim kosullari / veri isleme eki onayi (salon kaydinda; hangi surum, ne zaman)
--  * Abonelik takibi: odeme hangi tarihe kadar yapildi (yonetici girer)
--  * KVKK: yonetici askidaki salonu kalici olarak silebilir (ad onayiyla)
--  * Yonetici panelinde salon basina bu ayki SMS sayisi
-- =====================================================================

alter table tenants add column terms_accepted_at timestamptz;
alter table tenants add column terms_version text check (char_length(terms_version) <= 20);
alter table tenants add column paid_until date;

-- Salon kendi durumunu ve odeme tarihini degistiremez
create or replace function tenants_guard_status() returns trigger language plpgsql as $$
begin
  if (new.status is distinct from old.status or new.status_note is distinct from old.status_note
      or new.paid_until is distinct from old.paid_until)
     and current_user = 'app_user' then
    raise exception 'bu alan sadece yonetici tarafindan degistirilebilir' using errcode = '42501';
  end if;
  return new;
end $$;

-- Odeme: "su tarihe kadar odendi". null: takip edilmiyor.
create or replace function platform_set_paid_until(p_admin uuid, p_tenant uuid, p_until date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old date;
begin
  select paid_until into v_old from tenants where id = p_tenant for update;
  if not found then return; end if;
  update tenants set paid_until = p_until where id = p_tenant;
  insert into platform_audit (admin_id, action, target, meta)
    values (p_admin, 'tenant.paid_until', p_tenant::text, jsonb_build_object('old', v_old, 'new', p_until));
end $$;

/**
 * Kalici silme (KVKK silme talebi / ayrilan salon). Guvenlik icin:
 *  - sadece askidaki salon silinebilir (once askiya alinir)
 *  - salonun kisa adi aynen yazilmalidir
 * Tum randevu, musteri, kullanici ve kayitlari ile birlikte silinir (geri alinamaz).
 */
create or replace function platform_delete_tenant(p_admin uuid, p_tenant uuid, p_confirm_slug text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text; v_slug text; v_status text;
begin
  select name, slug, status into v_name, v_slug, v_status from tenants where id = p_tenant for update;
  if not found then return 'yok'; end if;
  if v_status <> 'suspended' then return 'askida_degil'; end if;
  if lower(trim(p_confirm_slug)) <> v_slug then return 'onay_hatali'; end if;
  delete from tenants where id = p_tenant;
  insert into platform_audit (admin_id, action, target, meta)
    values (p_admin, 'tenant.delete', null, jsonb_build_object('name', v_name, 'slug', v_slug));
  return 'ok';
end $$;

drop function if exists platform_tenants();
create function platform_tenants()
returns table (
  id uuid, name text, slug text, status text, status_note text, created_at timestamptz, status_changed_at timestamptz,
  owner_name text, owner_email text, owner_verified boolean,
  staff_active int, services_active int, hours_rows int,
  online_booking boolean, sms_enabled boolean, has_phone boolean, voice_enabled boolean,
  appts_7d int, upcoming int, sms_sent_7d int, sms_failed_7d int, sms_month int, last_login_at timestamptz,
  open_critical int, open_error int, open_warning int, paid_until date, terms_accepted_at timestamptz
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
    (select count(*)::int from appointments a
       where a.tenant_id = t.id and a.sms_status = 'sent' and a.sms_last_at >= date_trunc('month', now())),
    (select max(x.created_at) from sessions x where x.tenant_id = t.id),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'critical'),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'error'),
    (select count(*)::int from system_logs l where l.tenant_id = t.id and l.resolved_at is null and l.level = 'warning'),
    t.paid_until, t.terms_accepted_at
  from tenants t
  left join lateral (
    select u.name, u.email, u.email_verified_at from users u
    where u.tenant_id = t.id and u.role = 'owner' order by u.created_at limit 1
  ) o on true
  order by case t.status when 'pending' then 0 when 'suspended' then 1 else 2 end, t.created_at desc
$$;

revoke all on function platform_set_paid_until(uuid, uuid, date), platform_delete_tenant(uuid, uuid, text), platform_tenants() from public;
grant execute on function platform_set_paid_until(uuid, uuid, date), platform_delete_tenant(uuid, uuid, text), platform_tenants() to app_user;
