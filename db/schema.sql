-- Darkroom Ledger schema (single-owner, Neon/Postgres)
create table if not exists users (
  id serial primary key,
  email text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
-- v1.8: per-account UI theme (follows the owner across devices)
alter table users add column if not exists theme text not null default 'darkroom';

create table if not exists business_profile (
  id int primary key default 1 check (id = 1),
  name text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  logo_data text,               -- data URL (png/jpeg), <= ~500KB
  bank_name text not null default '',
  bank_account_name text not null default '',
  bank_account_no text not null default '',
  payment_notes text not null default ''
);
alter table business_profile add column if not exists registration_no text not null default '';  -- SSM business registration number
insert into business_profile (id) values (1) on conflict do nothing;

create table if not exists clients (
  id serial primary key,
  name text not null,
  name2 text,                   -- second name for couples ("Arun & Priya")
  company text,
  email text,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id serial primary key,
  slug text unique not null,
  name text unique not null,
  sort int not null default 0
);
insert into categories (slug, name, sort) values
  ('product','Product Photography',1),
  ('wedding','Wedding Photography',2),
  ('pre-wedding','Pre-Wedding Photography',3),
  ('engagement','Engagement Photography',4),
  ('dance','Dance Photography',5)
on conflict do nothing;

-- kind: package (fixed price + inclusions) | unit (per-unit service) | addon
create table if not exists catalog_items (
  id serial primary key,
  category_id int not null references categories(id) on delete cascade,
  kind text not null check (kind in ('package','unit','addon')),
  name text not null,
  description text not null default '',
  price numeric(12,2) not null default 0,
  unit_label text,              -- e.g. "per product", "per hour"
  inclusions jsonb not null default '[]'::jsonb,   -- array of strings (packages)
  active boolean not null default true,
  sort int not null default 0
);
create index if not exists catalog_items_cat on catalog_items(category_id, kind);

create table if not exists terms (
  category_id int primary key references categories(id) on delete cascade,
  body text not null default ''
);

create table if not exists counters (
  key text primary key,
  value int not null default 0
);

-- doc_type: invoice | quote
create table if not exists documents (
  id serial primary key,
  doc_type text not null check (doc_type in ('invoice','quote')),
  number text unique not null,
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','declined','converted','void')),
  client_id int references clients(id) on delete set null,
  category_id int references categories(id) on delete set null,
  issue_date date not null default current_date,
  due_date date,
  discount_type text not null default 'percent' check (discount_type in ('percent','amount')),
  discount_value numeric(12,2) not null default 0,
  tax_enabled boolean not null default false,
  tax_rate numeric(5,2) not null default 0,
  notes text not null default '',
  terms_text text not null default '',   -- snapshot printed on the PDF
  converted_from_id int references documents(id) on delete set null,
  converted_to_id int references documents(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists documents_type_status on documents(doc_type, status);

create table if not exists document_events (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  label text not null default '',        -- e.g. "Engagement", "Wedding day"
  event_date date not null,
  start_time time,
  end_time time,
  venue text not null default ''
);
create index if not exists document_events_date on document_events(event_date);

create table if not exists document_items (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  position int not null default 0,
  description text not null,
  qty numeric(12,2) not null default 1,
  rate numeric(12,2) not null default 0,
  inclusions jsonb not null default '[]'::jsonb,
  catalog_item_id int references catalog_items(id) on delete set null
);

create table if not exists payment_stages (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  position int not null default 0,
  label text not null,                   -- "Booking deposit", "2nd payment", "Balance"
  amount_type text not null default 'percent' check (amount_type in ('percent','amount')),
  amount_value numeric(12,2) not null,   -- % or RM as per amount_type
  due_date date,
  issued boolean not null default false  -- true once a stage-invoice has been issued
);

create table if not exists payments (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  stage_id int references payment_stages(id) on delete set null,
  paid_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default '',
  note text not null default ''
);

-- ============================================================================
-- v1.5: ShotLedger merge (bookings hub, costs & vendors, workflow, freelance gigs)
-- All statements are idempotent.
-- ============================================================================

-- Editable categories
alter table categories add column if not exists active boolean not null default true;
insert into categories (slug, name, sort) values
  ('corporate','Corporate Events',6),
  ('award','Award Ceremony',7)
on conflict do nothing;
insert into terms (category_id, body)
  select c.id, t.body from categories c
  join terms t on t.category_id = (select id from categories where slug = 'wedding')
  where c.slug in ('corporate','award')
on conflict do nothing;

-- A customised package line (edited for a specific client)
alter table document_items add column if not exists customised boolean not null default false;

-- Bookings: the hub tying a client's job together
create table if not exists bookings (
  id serial primary key,
  client_id int references clients(id) on delete set null,
  category_id int references categories(id) on delete set null,
  title text not null,
  status text not null default 'confirmed'
    check (status in ('enquiry','confirmed','shot','editing','delivered','closed','cancelled')),
  has_album boolean not null default false,
  amendment_rounds text not null default '',
  due_date date,                                  -- delivery due
  due_time text not null default '' check (due_time in ('','AM','PM')),
  notes text not null default '',
  checklist jsonb not null default '{}'::jsonb,   -- { step_key: true }
  source_ref text unique,                         -- ShotLedger id, for idempotent import
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bookings_status on bookings(status);
create index if not exists bookings_due on bookings(due_date);

create table if not exists booking_events (
  id serial primary key,
  booking_id int not null references bookings(id) on delete cascade,
  position int not null default 0,
  label text not null default '',
  event_date date,
  start_time time,
  end_time time,
  time_of_day text not null default '' check (time_of_day in ('','AM','PM')),  -- imported "AM/PM" only
  venue text not null default '',
  crew text not null default '',
  notes text not null default ''
);
create index if not exists booking_events_date on booking_events(event_date);

alter table documents add column if not exists booking_id int references bookings(id) on delete set null;
create index if not exists documents_booking on documents(booking_id);

-- Vendors and freelancers the company pays
create table if not exists vendors (
  id serial primary key,
  name text not null,
  default_role text not null default '',
  phone text not null default '',
  email text not null default '',
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Costs the company incurs on a booking
create table if not exists booking_costs (
  id serial primary key,
  booking_id int not null references bookings(id) on delete cascade,
  vendor_id int references vendors(id) on delete set null,
  kind text not null default 'other' check (kind in ('freelancer','editor','vendor','other')),
  payee text not null default '',
  role text not null default '',
  description text not null default '',
  amount numeric(12,2) not null default 0 check (amount >= 0),
  due_date date,
  paid boolean not null default false,
  paid_date date,
  source_ref text unique,
  created_at timestamptz not null default now()
);
create index if not exists booking_costs_booking on booking_costs(booking_id);

-- Jobs where the owner is hired by someone else as a shooter (income)
create table if not exists freelance_gigs (
  id serial primary key,
  name text not null,
  owner_name text not null default '',
  owner_contact text not null default '',
  shoot_date date,
  shoot_time text not null default '' check (shoot_time in ('','AM','PM')),
  location text not null default '',
  shooter_role text not null default 'Main' check (shooter_role in ('Main','2nd Shooter')),
  payment_amount numeric(12,2) not null default 0,
  paid boolean not null default false,
  paid_date date,
  photos_handover text not null default 'Incomplete' check (photos_handover in ('Incomplete','Complete')),
  next_action text not null default '',
  due_date date,
  due_time text not null default '' check (due_time in ('','AM','PM')),
  notes text not null default '',
  source_ref text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists freelance_gigs_date on freelance_gigs(shoot_date);

-- ============================================================================
-- v1.7 assistant ("Ask Darkroom"): proposals are written only after the owner confirms
-- ============================================================================
create table if not exists assistant_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id int not null,
  kind text not null,
  payload jsonb not null,
  summary jsonb not null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled','expired')),
  result_ref text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 hour')
);
create index if not exists assistant_proposals_user on assistant_proposals(user_id, status);

create table if not exists assistant_usage (
  id serial primary key,
  created_at timestamptz not null default now(),
  user_id int not null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0
);
create index if not exists assistant_usage_user_time on assistant_usage(user_id, created_at);

-- ============================================================================
-- v1.9 pwa-security: login throttling (state in the DB so it works on serverless) and session revocation
-- =====================================================================
create table if not exists login_attempts (
  key text primary key,            -- 'email:<address>' or 'ip:<address>'
  count int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table users add column if not exists token_version int not null default 0;
-- v1.9 remind-duitnow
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
-- v1.9 data-profit
create table if not exists expenses (
  id serial primary key,
  spent_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  category text not null default 'Other'
    check (category in ('Gear','Travel','Software','Marketing','Studio/Rent','Props','Insurance','Printing/Albums','Other')),
  vendor text not null default '',          -- who was paid
  note text not null default '',
  booking_id int references bookings(id) on delete set null,
  receipt_note text not null default '',    -- e.g. "paper receipt in the blue folder"
  created_at timestamptz not null default now()
);
create index if not exists expenses_date on expenses(spent_date);
create index if not exists expenses_booking on expenses(booking_id);

create table if not exists app_meta (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
-- v1.9 deposit-delivery

alter table business_profile add column if not exists default_deposit_percent int not null default 30;
alter table business_profile add column if not exists default_payment_terms_days int not null default 7;
do $$ begin
  alter table business_profile add constraint business_profile_deposit_pct check (default_deposit_percent between 0 and 100);
exception when duplicate_object then null; end $$;

alter table bookings add column if not exists delivered_date date;
alter table bookings add column if not exists gallery_url text not null default '';
alter table bookings add column if not exists album_status text not null default 'none';
alter table bookings add column if not exists album_notes text not null default '';
alter table bookings add column if not exists follow_up_date date;      -- enquiries: when to chase
do $$ begin
  alter table bookings add constraint bookings_album_status_chk
    check (album_status in ('none','designing','proof_sent','approved','printing','ready','collected'));
exception when duplicate_object then null; end $$;
create index if not exists bookings_follow_up on bookings(follow_up_date);

-- Starter extras for every active category, by (category, name). Prices are starting points the owner edits in Services.
-- Runs once (marker in counters) so extras the owner later renames or deletes are not re-added on every migrate.
do $$ begin
  if not exists (select 1 from counters where key = 'seed_extras_v19') then
    insert into catalog_items (category_id, kind, name, description, price, unit_label, inclusions, active, sort)
    select c.id, 'addon', x.name, x.descr, x.price, x.unit_label, '[]'::jsonb, true, x.sort
    from categories c
    cross join (values
      ('Overtime (per hour)', 'Coverage beyond the booked hours', 100.00, 'per hour', 90),
      ('Travel (outstation)', 'Set the amount per trip', 0.00, null, 91),
      ('Extra edited photos (per photo)', '', 12.00, 'per photo', 92),
      ('Rush delivery', 'Faster turnaround on edited photos', 250.00, null, 93)
    ) as x(name, descr, price, unit_label, sort)
    where c.active
      and not exists (select 1 from catalog_items ci where ci.category_id = c.id and ci.name = x.name);
    insert into counters (key, value) values ('seed_extras_v19', 1) on conflict do nothing;
  end if;
end $$;
-- v1.9 doc-lifecycle
-- ============================================================================
alter table documents add column if not exists void_reason text;
alter table documents add column if not exists voided_at timestamptz;
alter table documents add column if not exists revises_id int references documents(id) on delete set null;
alter table documents add column if not exists parent_id int references documents(id) on delete set null;
create index if not exists documents_parent on documents(parent_id);
create index if not exists documents_revises on documents(revises_id);

alter table payments add column if not exists deleted_at timestamptz;
alter table payments add column if not exists deleted_reason text;

-- Credit / adjustment recorded on an invoice. `amount` is the credited amount (positive); it reduces the balance.
create table if not exists document_adjustments (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  adj_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists document_adjustments_doc on document_adjustments(document_id);

create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id int,
  doc_number text,
  summary text not null default '',
  before jsonb,
  after jsonb
);
create index if not exists audit_log_at on audit_log(at desc, id desc);
create index if not exists audit_log_doc on audit_log(doc_number);

-- v1.10 client-kinds
alter table clients add column if not exists kind text not null default 'own';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_kind_check') then
    alter table clients add constraint clients_kind_check check (kind in ('own','freelance'));
  end if;
end $$;
alter table clients add column if not exists notes text;
alter table clients add column if not exists contact_person text;  -- freelance clients: who at the company I deal with
create index if not exists clients_kind on clients(kind);
alter table freelance_gigs add column if not exists client_id int references clients(id) on delete set null;
create index if not exists freelance_gigs_client on freelance_gigs(client_id);

-- v1.11 freelance-invoice
alter table documents add column if not exists gig_id int references freelance_gigs(id) on delete set null;
create index if not exists documents_gig on documents(gig_id);

-- freelance job expenses (tolls, petrol...): an expense belongs to a booking OR a job, never both
alter table expenses add column if not exists gig_id int references freelance_gigs(id) on delete set null;
alter table expenses add column if not exists reimbursable boolean not null default false;
alter table expenses add column if not exists billed_document_id int references documents(id) on delete set null;
create index if not exists expenses_gig on expenses(gig_id);
create index if not exists expenses_billed on expenses(billed_document_id);

-- v1.12 google-calendar
-- Exact job times (AM/PM stays; it is derived from start_time when times are given)
alter table freelance_gigs add column if not exists start_time time;
alter table freelance_gigs add column if not exists end_time time;

-- Google sign-in for the calendar sync. Tokens are stored encrypted (AES-256-GCM); the table is never exported or backed up.
create table if not exists google_connections (
  user_id int primary key references users(id) on delete cascade,
  google_email text not null,
  refresh_token_enc text,
  access_token_enc text,
  access_expires_at timestamptz,
  scopes text not null default '',
  watched_calendars jsonb not null default '["primary"]'::jsonb,
  write_calendar_id text not null default 'primary',
  colour_map jsonb not null default '{"5":"freelance","11":"own"}'::jsonb,
  push_enabled boolean not null default true,
  lookback_days int not null default 0 check (lookback_days between 0 and 365),
  needs_reconnect boolean not null default false,
  inbox_count int,
  inbox_checked_at timestamptz,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text,
  last_error_at timestamptz
);

-- Links between Google events and jobs/bookings (or events the owner chose to ignore)
create table if not exists calendar_links (
  id serial primary key,
  google_calendar_id text not null,
  google_event_id text not null,
  kind text not null check (kind in ('gig','booking','ignored')),
  gig_id int references freelance_gigs(id) on delete set null,
  booking_id int references bookings(id) on delete set null,
  event_pos int not null default 0,          -- which event of a booking (position)
  etag text,
  google_updated text,
  event_start text,                          -- start as last synced ("2026-10-12T09:00" or "2026-10-12")
  event_end text,
  location text not null default '',
  summary text not null default '',
  created_at timestamptz not null default now(),
  unique (google_calendar_id, google_event_id)
);
create index if not exists calendar_links_gig on calendar_links(gig_id);
create index if not exists calendar_links_booking on calendar_links(booking_id);

-- v1.13 home-charts
-- Optional yearly earnings target shown as a progress bar on Home
alter table business_profile add column if not exists yearly_target numeric(12,2);

-- v1.14 crm
-- Where a client came from, free tags, dated notes, to-do tasks and yearly special dates
alter table clients add column if not exists lead_source text not null default '';
alter table clients add column if not exists tags text[] not null default '{}';
create table if not exists client_notes (
  id serial primary key,
  client_id int not null references clients(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists client_notes_client on client_notes(client_id);
create table if not exists tasks (
  id serial primary key,
  title text not null,
  due_date date,
  client_id int references clients(id) on delete set null,
  booking_id int references bookings(id) on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tasks_open on tasks(due_date) where done_at is null;
create table if not exists special_dates (
  id serial primary key,
  client_id int not null references clients(id) on delete cascade,
  label text not null,
  month int not null check (month between 1 and 12),
  day int not null check (day between 1 and 31),
  year int,
  created_at timestamptz not null default now()
);
create index if not exists special_dates_client on special_dates(client_id);

-- v2.0 job payment plan (Stage 3). Additive only: three nullable columns, no existing row is changed.
-- Rollback (only if ever needed): alter table bookings drop column deposit_percent, drop column deposit_due, drop column balance_due;
alter table bookings add column if not exists deposit_percent numeric(5,2);
alter table bookings add column if not exists deposit_due date;
alter table bookings add column if not exists balance_due date;

-- v2.1 expected amount on an own job (the short Add job form's "How much"). Additive: one nullable column.
-- Rollback (only if ever needed): alter table bookings drop column expected_amount;
alter table bookings add column if not exists expected_amount numeric(12,2);

-- v2.2 freelance done (the Done tick on a freelance job). Additive: two columns, no existing row is edited.
-- Rollback (only if ever needed; loses the Done ticks): alter table freelance_gigs drop column if exists done, drop column if exists done_at;
alter table freelance_gigs add column if not exists done boolean not null default false;
alter table freelance_gigs add column if not exists done_at date;
