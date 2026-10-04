-- Darkroom Ledger: upgrade the LIVE database to v1.7 (bookings, costs, gigs, editable categories, Ask Darkroom).
-- Safe to run more than once. Paste into the Neon SQL Editor and click Run.
begin;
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
commit;
