-- =====================================================================
-- Salonun engelledigi numaralar: bu numaralar online sayfadan ve telefon
-- asistanindan randevu alamaz. Panelden elle randevu verilirken uyari gosterilir.
-- =====================================================================

create table blocked_phones (
  tenant_id uuid not null references tenants(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (tenant_id, phone)
);

alter table blocked_phones enable row level security;
alter table blocked_phones force row level security;
create policy tenant_isolation on blocked_phones
  using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update, delete on blocked_phones to app_user;
