-- v1.9 remind-duitnow: WhatsApp reminder tracking + DuitNow QR / payment reference on invoice PDFs.
-- Additive and safe to re-run. Existing data is untouched.
alter table business_profile add column if not exists duitnow_id text not null default '';
alter table business_profile add column if not exists duitnow_qr_data text;                 -- data URL (png), <= ~500KB
alter table business_profile add column if not exists payment_reference_prefix text not null default '';

alter table documents add column if not exists sent_at timestamptz;                          -- when a quote/invoice was marked sent
alter table documents add column if not exists last_reminded_at timestamptz;
alter table documents add column if not exists reminder_count int not null default 0;
alter table payment_stages add column if not exists last_reminded_at timestamptz;
alter table payment_stages add column if not exists reminder_count int not null default 0;
-- best-effort backfill so existing sent quotes can show up as "awaiting reply"
update documents set sent_at = created_at where sent_at is null and status <> 'draft';
