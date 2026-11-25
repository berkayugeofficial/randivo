-- Berber primi: tamamlanan randevu gelirinin yuzdesi (kazanc raporunda aylik prim hesabi icin). Bos = prim yok.
alter table staff add column commission_pct smallint check (commission_pct is null or commission_pct between 0 and 100);
