-- Kazanc payi: berberin varsayilan payi staff.commission_pct'te; bazi hizmetlerde farkli pay burada.
-- Rapor her tamamlanan randevu icin: fiyat x (hizmete ozel pay, yoksa varsayilan pay) / 100.
create table staff_service_shares (
  tenant_id uuid not null,
  staff_id uuid not null,
  service_id uuid not null,
  pct smallint not null check (pct between 0 and 100),
  primary key (staff_id, service_id),
  foreign key (tenant_id, staff_id) references staff(tenant_id, id) on delete cascade,
  foreign key (tenant_id, service_id) references services(tenant_id, id) on delete cascade
);

alter table staff_service_shares enable row level security;
alter table staff_service_shares force row level security;
create policy tenant_isolation on staff_service_shares
  using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());
grant select, insert, update, delete on staff_service_shares to app_user;
