-- =====================================================================
-- Salon gorselleri: kapak fotografi ve logo. Sunucuda kucultulmus WebP olarak
-- (konum vb. bilgiler silinmis) veritabaninda tutulur; boylece gunluk yedege dahildir.
-- =====================================================================

create table tenant_images (
  tenant_id uuid not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('logo', 'cover')),
  data bytea not null check (octet_length(data) between 1 and 1500000),
  width int not null check (width between 1 and 4000),
  height int not null check (height between 1 and 4000),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, kind)
);

alter table tenant_images enable row level security;
alter table tenant_images force row level security;
create policy tenant_isolation on tenant_images
  using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());
grant select, insert, update, delete on tenant_images to app_user;

-- Herkese acik sayfa icin: salonun gorsel surumleri (veri olmadan). Sadece aktif salonlar.
create function public_tenant_images(p_slug text)
returns table (kind text, updated_at timestamptz, width int, height int)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.kind, i.updated_at, i.width, i.height
  from tenant_images i join tenants t on t.id = i.tenant_id
  where t.slug = lower(p_slug) and t.status = 'active'
$$;

-- Gorselin kendisi (randevu sayfasi ve panel <img> icin). Sadece aktif salonlar.
create function public_tenant_image(p_slug text, p_kind text)
returns table (data bytea, updated_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.data, i.updated_at
  from tenant_images i join tenants t on t.id = i.tenant_id
  where t.slug = lower(p_slug) and t.status = 'active' and i.kind = p_kind
$$;

revoke all on function public_tenant_images(text) from public;
revoke all on function public_tenant_image(text, text) from public;
grant execute on function public_tenant_images(text) to app_user;
grant execute on function public_tenant_image(text, text) to app_user;
