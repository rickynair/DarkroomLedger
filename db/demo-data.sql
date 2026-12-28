-- NOTE: the full, up-to-date demo refresh (all current features, wipes and re-seeds operational data) lives in db/demo-refresh.sql.
-- This file is the original, smaller seed and is kept for reference.
-- Fictional demo data for a "Demo Studio" deployment. Dates are relative to today.
-- Run on a fresh database AFTER schema + catalog seed. Not for real businesses.
begin;

update business_profile set
  name = 'Demo Studio', address = '12 Jalan Contoh, 50450 Kuala Lumpur', phone = '+60 12-345 6789',
  email = 'hello@demostudio.example', registration_no = 'DEMO-000000-X',
  bank_name = 'Demo Bank Berhad', bank_account_name = 'Demo Studio', bank_account_no = '0000 1111 2222',
  payment_notes = 'Please use the invoice number as the payment reference.'
where id = 1;

insert into clients (name, name2, company, email, phone) values
  ('Aisha Rahman', 'Daniel Lim', null, 'aisha.demo@example.com', '012-111 2233'),
  ('Priya Nair', 'Arun Kumar', null, 'priya.demo@example.com', '013-222 3344'),
  ('Wong Mei Ling', null, 'Bright Future Sdn Bhd', 'meiling.demo@example.com', '016-333 4455'),
  ('Hafiz Ismail', null, 'Nusantara Awards Committee', 'hafiz.demo@example.com', '017-444 5566'),
  ('Sarah Tan', 'Jason Lee', null, 'sarah.demo@example.com', '011-555 6677'),
  ('Kenji Studio Cafe', null, 'Kenji Cafe', 'kenji.demo@example.com', '018-666 7788');

insert into vendors (name, default_role, phone) values
  ('Farid Azmi', '2nd shooter', '012-900 1001'),
  ('Lina Chong', 'Editor', '012-900 1002'),
  ('Raj Albums', 'Album printing', '012-900 1003'),
  ('SkyView Drone', 'Drone operator', '012-900 1004');

do $$
declare
  cl int; cat int; b int; d int; it record; st int;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  -- helper-free inline blocks: booking 1, Wedding (delivered soon), invoice paid in full
  select id into cl from clients where name = 'Aisha Rahman';
  select id into cat from categories where slug = 'wedding';
  insert into bookings (client_id, category_id, title, status, has_album, due_date, notes, checklist)
  values (cl, cat, 'Aisha & Daniel Wedding', 'editing', true, today + 21, 'Reception at the ballroom, 7pm.',
    '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true,"client_selects":true}') returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew)
  values (b, 0, 'Solemnisation', today - 9, '10:00', '12:00', 'Masjid Putra, Putrajaya', 'Main + 2nd'),
         (b, 1, 'Reception', today - 9, '19:00', '23:00', 'Grand Ballroom, Mandarin Oriental KL', 'Main + 2nd');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('invoice', 'INV-0001', 'sent', cl, cat, b, today - 40, today - 10,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and name = 'Gold Wedding';
  insert into document_items (document_id, position, description, qty, rate, catalog_item_id)
  select d, 1, name, 1, price, id from catalog_items where category_id = cat and name = 'Album upgrade';
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued)
  values (d, 0, 'Booking deposit', 'percent', 30, today - 40, true),
         (d, 1, '2nd payment', 'percent', 40, today - 20, true),
         (d, 2, 'Balance', 'percent', 30, today - 10, true);
  insert into payments (document_id, stage_id, paid_date, amount, method)
  select d, id, today - 38, 1575, 'Bank transfer' from payment_stages where document_id = d and position = 0;
  insert into payments (document_id, stage_id, paid_date, amount, method)
  select d, id, today - 18, 2100, 'Bank transfer' from payment_stages where document_id = d and position = 1;
  insert into payments (document_id, stage_id, paid_date, amount, method)
  select d, id, today - 8, 1575, 'DuitNow' from payment_stages where document_id = d and position = 2;
  insert into booking_costs (booking_id, vendor_id, kind, payee, role, description, amount, paid, paid_date)
  values (b, (select id from vendors where name = 'Farid Azmi'), 'freelancer', 'Farid Azmi', '2nd shooter', 'Wedding day', 500, true, today - 5),
         (b, (select id from vendors where name = 'Lina Chong'), 'editor', 'Lina Chong', 'Editor', 'Culling and edit', 600, false, null);

  -- booking 2, Engagement, overdue unpaid balance
  select id into cl from clients where name = 'Priya Nair';
  select id into cat from categories where slug = 'engagement';
  insert into bookings (client_id, category_id, title, status, due_date, checklist)
  values (cl, cat, 'Priya & Arun Engagement', 'shot', today + 7, '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true}') returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
  values (b, 0, 'Engagement ceremony', today - 3, '16:00', '20:00', 'Brickfields, KL');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('invoice', 'INV-0002', 'sent', cl, cat, b, today - 25, today - 5,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and name = 'Engagement Classic';
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued)
  values (d, 0, 'Booking deposit', 'percent', 50, today - 25, true), (d, 1, 'Balance', 'percent', 50, today - 5, true);
  insert into payments (document_id, stage_id, paid_date, amount, method)
  select d, id, today - 24, 1100, 'Bank transfer' from payment_stages where document_id = d and position = 0;
  insert into booking_costs (booking_id, kind, payee, role, description, amount, paid)
  values (b, 'vendor', 'SkyView Drone', 'Drone operator', 'Aerial shots', 300, false);

  -- booking 3, Corporate event, quote accepted
  select id into cl from clients where name = 'Wong Mei Ling';
  select id into cat from categories where slug = 'corporate';
  insert into bookings (client_id, category_id, title, status, due_date)
  values (cl, cat, 'Bright Future Annual Dinner', 'confirmed', today + 35) returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
  values (b, 0, 'Annual dinner', today + 14, '18:30', '22:30', 'Sunway Resort Hotel');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('quote', 'QUO-0001', 'accepted', cl, cat, b, today - 6, today + 8,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and name = 'Half-day Event Coverage';
  insert into document_items (document_id, position, description, qty, rate, catalog_item_id)
  select d, 1, name, 1, price, id from catalog_items where category_id = cat and name = 'Second photographer';

  -- booking 4, Award ceremony, enquiry with draft quote
  select id into cl from clients where name = 'Hafiz Ismail';
  select id into cat from categories where slug = 'award';
  insert into bookings (client_id, category_id, title, status, due_date)
  values (cl, cat, 'Nusantara Awards Night', 'enquiry', today + 60) returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
  values (b, 0, 'Awards ceremony', today + 40, '19:00', '23:00', 'KLCC Convention Centre');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('quote', 'QUO-0002', 'sent', cl, cat, b, today - 2, today + 12,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and kind = 'package' order by price limit 1;

  -- booking 5, Wedding upcoming, deposit invoice sent (draft stages)
  select id into cl from clients where name = 'Sarah Tan';
  select id into cat from categories where slug = 'wedding';
  insert into bookings (client_id, category_id, title, status, has_album, due_date)
  values (cl, cat, 'Sarah & Jason Wedding', 'confirmed', true, today + 90) returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
  values (b, 0, 'Wedding day', today + 45, '11:00', '22:00', 'Putrajaya Marriott');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('invoice', 'INV-0003', 'sent', cl, cat, b, today - 4, today + 10,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and name = 'Platinum Wedding';
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued)
  values (d, 0, 'Booking deposit', 'percent', 30, today + 10, true), (d, 1, '2nd payment', 'percent', 40, today + 30, false),
         (d, 2, 'Balance', 'percent', 30, today + 38, false);

  -- booking 6, Product, delivered and closed
  select id into cl from clients where name = 'Kenji Studio Cafe';
  select id into cat from categories where slug = 'product';
  insert into bookings (client_id, category_id, title, status, due_date, checklist)
  values (cl, cat, 'Kenji Cafe Menu Shoot', 'delivered', today - 15,
    '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true,"client_selects":true,"edit_photos":true,"final_payment":true,"deliver_final":true}') returning id into b;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue)
  values (b, 0, 'Menu shoot', today - 30, '09:00', '13:00', 'Kenji Cafe, Bangsar');
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text)
  values ('invoice', 'INV-0004', 'sent', cl, cat, b, today - 35, today - 28,
          (select body from terms where category_id = cat)) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions, catalog_item_id)
  select d, 0, name, 1, price, inclusions, id from catalog_items where category_id = cat and name = 'Brand Pack';
  insert into payments (document_id, paid_date, amount, method) values (d, today - 29, 1500, 'Cash');
  insert into booking_costs (booking_id, kind, payee, role, description, amount, paid, paid_date)
  values (b, 'editor', 'Lina Chong', 'Editor', 'Retouching', 250, true, today - 18);

  insert into counters (key, value) values ('invoice', 4), ('quote', 2)
    on conflict (key) do update set value = excluded.value;
end $$;

-- Chen Wedding is the legacy case: photos Complete and paid but never ticked Done (still counts as Completed)
insert into freelance_gigs (name, owner_name, owner_contact, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, done, done_at) values
  ('Chen Wedding (2nd shooter)', 'Studio Lumina', '012-700 1100', current_date - 95, 'PM', 'Subang Jaya', '2nd Shooter', 500, true, current_date - 85, 'Complete', '', false, null),
  ('Lim & Co Wedding (2nd shooter)', 'Studio Lumina', '012-700 1100', current_date - 20, 'PM', 'Shah Alam', '2nd Shooter', 450, true, current_date - 10, 'Complete', '', true, current_date - 20),
  ('Product launch event', 'BrandHaus Agency', '012-700 2200', current_date - 6, 'AM', 'Mont Kiara', 'Main', 800, false, null, 'Incomplete', 'Send selects by Friday', true, current_date - 6),
  ('Graduation portraits', 'Campus Events', '012-700 3300', current_date + 12, 'AM', 'UM Campus', 'Main', 600, false, null, 'Incomplete', '', false, null),
  ('Wedding (2nd shooter)', 'Studio Lumina', '012-700 1100', current_date + 25, 'PM', 'Petaling Jaya', '2nd Shooter', 500, false, null, 'Incomplete', '', false, null);

commit;
