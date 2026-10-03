-- Darkroom Ledger schema (single-owner, Neon/Postgres)
create table if not exists users (
  id serial primary key,
  email text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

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
