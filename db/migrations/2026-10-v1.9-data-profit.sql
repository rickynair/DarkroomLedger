-- v1.9 data-profit: expenses (profit view) and app_meta (last-backup timestamp).
-- Additive and safe to re-run.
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
