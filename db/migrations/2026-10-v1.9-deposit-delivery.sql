-- v1.9 deposit-delivery: deposit-first defaults, overtime/travel add-ons, delivery + album tracking.
-- Additive and safe to re-run. Existing data is untouched.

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
