-- v2.1 expected amount on an own job (the short Add job form's "How much"). Additive: one nullable column.
-- Rollback (only if ever needed): alter table bookings drop column expected_amount;
alter table bookings add column if not exists expected_amount numeric(12,2);
