-- v2.0 job payment plan (Stage 3). Additive only: three nullable columns, no existing row is changed.
-- Rollback (only if ever needed): alter table bookings drop column deposit_percent, drop column deposit_due, drop column balance_due;
alter table bookings add column if not exists deposit_percent numeric(5,2);
alter table bookings add column if not exists deposit_due date;
alter table bookings add column if not exists balance_due date;
