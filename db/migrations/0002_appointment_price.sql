-- Randevu aninda gecerli fiyati randevuya kaydet.
-- Boylece hizmet fiyati sonradan degisse bile gecmis kazanc raporlari bozulmaz.
alter table appointments add column price_cents int not null default 0 check (price_cents >= 0);

update appointments a set price_cents = s.price_cents
from services s where s.id = a.service_id;

-- Kazanc raporlari icin
create index appointments_tenant_status_start on appointments (tenant_id, status, starts_at);
