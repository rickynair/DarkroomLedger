-- Demo Studio full refresh. FICTIONAL data only (example.com emails, clearly fake +60 12-xxx numbers).
-- Run AFTER the schema is current (schema.sql up to v2.2). Re-runnable: it wipes the demo's operational data first.
-- KEEPS: users, business_profile (identity, logo, theme), categories, catalog_items (+ extras add-ons), terms.
-- Every statement is self-contained: run them one at a time, in order. The big DO $$ ... $$ block is ONE statement.
-- All dates are relative to today (Malaysia time) so the demo always looks current.

-- 1. Wipe operational data, FK-safe order
delete from payments;
delete from payment_stages;
delete from document_items;
delete from document_events;
delete from document_adjustments;
delete from audit_log;
delete from expenses;
delete from booking_costs;
delete from booking_events;
delete from documents;
delete from bookings;
delete from freelance_gigs;
delete from vendors;
delete from clients;

-- 2. Business profile: keep identity, set deposit/terms defaults and a text-only DuitNow ID (no QR)
update business_profile set
  default_deposit_percent = 30, default_payment_terms_days = 7,
  duitnow_id = 'DemoStudio-DuitNow', duitnow_qr_data = null
where id = 1;

-- 3. Clients: 8 own-project clients + 3 freelance clients
insert into clients (name, name2, company, email, phone, kind, contact_person, notes) values
  ('Aisha Rahman', 'Daniel Lim', null, 'aisha.demo@example.com', '+60 12-301 1001', 'own', null, null),
  ('Priya Nair', 'Arun Kumar', null, 'priya.demo@example.com', '+60 12-301 1002', 'own', null, null),
  ('Wong Mei Ling', null, 'Bright Future Sdn Bhd', 'meiling.demo@example.com', '+60 12-301 1003', 'own', null, null),
  ('Hafiz Ismail', null, 'Nusantara Awards Committee', 'hafiz.demo@example.com', '+60 12-301 1004', 'own', null, null),
  ('Sarah Tan', 'Jason Lee', null, 'sarah.demo@example.com', '+60 12-301 1005', 'own', null, null),
  ('Kenji Cafe', null, 'Kenji Studio Cafe', 'kenji.demo@example.com', '+60 12-301 1006', 'own', null, null),
  ('Nurul Huda', 'Amir Hakim', null, 'nurul.demo@example.com', '+60 12-301 1007', 'own', null, null),
  ('Tan Wei Jie', null, 'Lotus Dance Academy', 'weijie.demo@example.com', '+60 12-301 1008', 'own', null, null),
  ('Studio Lumina', null, null, 'hello@lumina.example.com', '+60 12-302 2001', 'freelance', 'Rachel Goh', 'Wedding studio. Books me as 2nd shooter, pays within 2 weeks.'),
  ('BrandHaus Agency', null, null, 'accounts@brandhaus.example.com', '+60 12-302 2002', 'freelance', 'Daniel Ooi', 'Corporate and launch events. Invoice them after each job.'),
  ('Campus Events', null, null, 'events@campus.example.com', '+60 12-302 2003', 'freelance', 'Siti Aminah', 'Graduation season is busy: portraits at the faculty hall.');

-- 4. Vendors and crew
insert into vendors (name, default_role, phone, email) values
  ('Farid Azmi', '2nd shooter', '+60 12-303 3001', 'farid.demo@example.com'),
  ('Lina Chong', 'Editor', '+60 12-303 3002', 'lina.demo@example.com'),
  ('Raj Albums', 'Album printing', '+60 12-303 3003', ''),
  ('SkyView Drone', 'Drone operator', '+60 12-303 3004', '');

-- 5. Bookings, quotes, invoices, payments, costs, freelance jobs, expenses
do $$
declare
  t date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  c_aisha int; c_priya int; c_wong int; c_hafiz int; c_sarah int; c_kenji int; c_nurul int; c_lotus int;
  f_lumina int; f_brand int; f_campus int;
  k_wed int; k_eng int; k_corp int; k_award int; k_pre int; k_prod int; k_dance int;
  v_farid int; v_lina int; v_raj int; v_sky int;
  b_launch int; b_sengage int; b_lotus1 int; b_bf1 int; b_priya_pre int; b_hafiz1 int; b_lotus2 int; b_aisha int;
  b_kenji1 int; b_nurul int; b_priya_eng int; b_bf2 int; b_kenji2 int; b_sarah_wed int; b_sarah_pre int; b_wong int;
  b_hafiz2 int; b_lotus3 int; b_lotus_cancel int;
  g1 int; g2 int; g3 int; g4 int; g5 int; g6 int; g7 int;
  d int; d_bf_orig int; d_bf_rev int; d_nurul int; d_sarah int; d_bf_q int; d_sarah_q int; d_sarah_inv int;
  e1 int; e2 int; e3 int;
  ck_prep text := '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true}';
  ck_shot text := '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true}';
  ck_edit text := '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true,"client_selects":true}';
  ck_done text := '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true,"client_selects":true,"edit_photos":true,"final_payment":true,"deliver_final":true}';
  ck_done_album text := '{"invoice_sent":true,"payment_receipt":true,"prep_shoot":true,"shoot_event":true,"backup_card":true,"convert_jpeg":true,"upload_link":true,"client_selects":true,"edit_photos":true,"album_layouts":true,"album_approval":true,"album_send_to_print":true,"final_payment":true,"deliver_final":true}';
begin
  select id into c_aisha from clients where name = 'Aisha Rahman';
  select id into c_priya from clients where name = 'Priya Nair';
  select id into c_wong from clients where name = 'Wong Mei Ling';
  select id into c_hafiz from clients where name = 'Hafiz Ismail';
  select id into c_sarah from clients where name = 'Sarah Tan';
  select id into c_kenji from clients where name = 'Kenji Cafe';
  select id into c_nurul from clients where name = 'Nurul Huda';
  select id into c_lotus from clients where name = 'Tan Wei Jie';
  select id into f_lumina from clients where name = 'Studio Lumina';
  select id into f_brand from clients where name = 'BrandHaus Agency';
  select id into f_campus from clients where name = 'Campus Events';
  select id into k_wed from categories where slug = 'wedding';
  select id into k_eng from categories where slug = 'engagement';
  select id into k_corp from categories where slug = 'corporate';
  select id into k_award from categories where slug = 'award';
  select id into k_pre from categories where slug = 'pre-wedding';
  select id into k_prod from categories where slug = 'product';
  select id into k_dance from categories where slug = 'dance';
  select id into v_farid from vendors where name = 'Farid Azmi';
  select id into v_lina from vendors where name = 'Lina Chong';
  select id into v_raj from vendors where name = 'Raj Albums';
  select id into v_sky from vendors where name = 'SkyView Drone';

  ------------------------------------------------------------------ bookings
  -- history (closed / delivered)
  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_kenji, k_prod, 'Kenji Cafe Launch Menu', 'closed', t - 205, ck_done::jsonb, t - 208, 'https://gallery.example.com/kenji-launch', now() - interval '232 days') returning id into b_launch;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_launch, 0, 'Menu shoot', t - 228, '09:00', '13:00', 'Kenji Cafe, Bangsar');

  insert into bookings (client_id, category_id, title, status, has_album, album_status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_sarah, k_eng, 'Sarah & Jason Engagement', 'closed', true, 'collected', t - 160, ck_done_album::jsonb, t - 165, 'https://gallery.example.com/sarah-jason-engagement', now() - interval '206 days') returning id into b_sengage;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_sengage, 0, 'Engagement session', t - 195, '17:00', '20:00', 'Taman Tugu, Kuala Lumpur');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_lotus, k_dance, 'Lotus Academy Group Shoot', 'closed', t - 140, ck_done::jsonb, t - 145, 'https://gallery.example.com/lotus-group', now() - interval '180 days') returning id into b_lotus1;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_lotus1, 0, 'Group performance', t - 170, '14:00', '17:00', 'Lotus Dance Studio, Petaling Jaya');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_wong, k_corp, 'Bright Future Conference', 'closed', t - 115, ck_done::jsonb, t - 118, 'https://gallery.example.com/bright-future-conference', now() - interval '158 days') returning id into b_bf1;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_bf1, 0, 'Annual conference', t - 146, '08:30', '17:30', 'Sunway Convention Centre');

  insert into bookings (client_id, category_id, title, status, has_album, album_status, due_date, checklist, delivered_date, gallery_url, album_notes, created_at)
  values (c_priya, k_pre, 'Priya & Arun Pre-Wedding', 'delivered', true, 'printing', t - 70, ck_done_album::jsonb, t - 75, 'https://gallery.example.com/priya-arun-prewedding', 'Layflat album, 20 pages. Printer says ready in about 10 days.', now() - interval '120 days') returning id into b_priya_pre;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_priya_pre, 0, 'Pre-wedding shoot', t - 106, '06:30', '11:00', 'Bukit Tabur & Kuala Selangor');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_hafiz, k_award, 'Nusantara Awards Night 2026', 'closed', t - 62, ck_done::jsonb, t - 68, 'https://gallery.example.com/nusantara-awards', now() - interval '110 days') returning id into b_hafiz1;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_hafiz1, 0, 'Awards ceremony', t - 82, '19:00', '23:00', 'Grand Ballroom, KL Convention Centre');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_lotus, k_dance, 'Lotus Academy Recital', 'closed', t - 28, ck_done::jsonb, t - 32, 'https://gallery.example.com/lotus-recital', now() - interval '75 days') returning id into b_lotus2;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_lotus2, 0, 'Recital', t - 57, '15:00', '19:00', 'Pentas Auditorium, Subang');

  insert into bookings (client_id, category_id, title, status, has_album, album_status, album_notes, amendment_rounds, due_date, notes, checklist, created_at)
  values (c_aisha, k_wed, 'Aisha & Daniel Wedding', 'editing', true, 'designing', 'Couple wants a dark green linen cover.', '2 rounds included', t + 21, 'Reception at the ballroom, 7pm. Family formals list is in the notes app.', ck_edit::jsonb, now() - interval '70 days') returning id into b_aisha;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew) values
    (b_aisha, 0, 'Solemnisation', t - 9, '10:00', '12:00', 'Masjid Putra, Putrajaya', 'Main + 2nd'),
    (b_aisha, 1, 'Reception', t - 9, '19:00', '23:00', 'Grand Ballroom, Mandarin Oriental KL', 'Main + 2nd');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, delivered_date, gallery_url, created_at)
  values (c_kenji, k_prod, 'Kenji Cafe Menu Shoot', 'delivered', t - 12, ck_done::jsonb, t - 10, 'https://gallery.example.com/kenji-menu', now() - interval '45 days') returning id into b_kenji1;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_kenji1, 0, 'Menu shoot', t - 30, '09:00', '13:00', 'Kenji Cafe, Bangsar');

  insert into bookings (client_id, category_id, title, status, has_album, album_status, due_date, notes, checklist, created_at)
  values (c_nurul, k_pre, 'Nurul & Amir Pre-Wedding', 'shot', true, 'proof_sent', t + 18, 'Golden hour at the tea farm. Client wants warm tones.', ck_shot::jsonb, now() - interval '30 days') returning id into b_nurul;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_nurul, 0, 'Pre-wedding shoot', t - 6, '16:30', '19:30', 'Boh Tea Plantation, Cameron Highlands');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, created_at)
  values (c_priya, k_eng, 'Priya & Arun Engagement', 'shot', t + 7, ck_shot::jsonb, now() - interval '28 days') returning id into b_priya_eng;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_priya_eng, 0, 'Engagement ceremony', t - 3, '16:00', '20:00', 'Brickfields, Kuala Lumpur');

  insert into bookings (client_id, category_id, title, status, due_date, notes, checklist, created_at)
  values (c_wong, k_corp, 'Bright Future Annual Dinner', 'confirmed', t + 35, 'Dress code is black tie. Need a shot list from the MC.', ck_prep::jsonb, now() - interval '20 days') returning id into b_bf2;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew) values (b_bf2, 0, 'Annual dinner', t + 14, '18:30', '22:30', 'Sunway Resort Hotel', 'Main + 2nd');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, created_at)
  values (c_kenji, k_prod, 'Kenji Cafe Seasonal Menu', 'editing', t + 5, ck_edit::jsonb, now() - interval '14 days') returning id into b_kenji2;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_kenji2, 0, 'Seasonal menu shoot', t - 14, '09:30', '13:30', 'Kenji Cafe, Bangsar');

  insert into bookings (client_id, category_id, title, status, has_album, due_date, notes, created_at)
  values (c_sarah, k_wed, 'Sarah & Jason Wedding', 'confirmed', true, t + 90, 'Garden ceremony, indoor reception. Bride wants a flat-lay of the rings.', now() - interval '25 days') returning id into b_sarah_wed;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue, crew) values (b_sarah_wed, 0, 'Wedding day', t + 45, '11:00', '22:00', 'Putrajaya Marriott', 'Main + 2nd');

  insert into bookings (client_id, category_id, title, status, due_date, notes, created_at)
  values (c_sarah, k_pre, 'Sarah & Jason Pre-Wedding', 'confirmed', t + 20, 'Sunset session, bring the picnic props.', now() - interval '12 days') returning id into b_sarah_pre;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_sarah_pre, 0, 'Sunset session', t + 2, '17:00', '19:30', 'Botanical Garden, Putrajaya');

  insert into bookings (client_id, category_id, title, status, due_date, checklist, created_at)
  values (c_wong, k_corp, 'Bright Future Staff Headshots', 'confirmed', t + 10, ck_prep::jsonb, now() - interval '6 days') returning id into b_wong;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_wong, 0, 'Headshot day', t + 3, '09:00', '15:00', 'Bright Future HQ, Mont Kiara');

  -- enquiries with follow-up dates
  insert into bookings (client_id, category_id, title, status, due_date, follow_up_date, notes, created_at)
  values (c_hafiz, k_award, 'Nusantara Awards Night 2027', 'enquiry', t + 130, t + 2, 'Asked for the Gala Premium package. Wants a decision by month end.', now() - interval '7 days') returning id into b_hafiz2;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_hafiz2, 0, 'Awards ceremony', t + 110, '19:00', '23:00', 'KLCC Convention Centre');

  insert into bookings (client_id, category_id, title, status, due_date, follow_up_date, notes, created_at)
  values (c_lotus, k_dance, 'Lotus Academy Annual Showcase', 'enquiry', t + 75, t - 1, 'Waiting for the academy committee to confirm the venue.', now() - interval '6 days') returning id into b_lotus3;
  insert into booking_events (booking_id, position, label, event_date, start_time, end_time, venue) values (b_lotus3, 0, 'Showcase', t + 55, '14:00', '18:00', 'Pentas Auditorium, Subang');

  insert into bookings (client_id, category_id, title, status, notes, created_at)
  values (c_lotus, k_dance, 'Lotus Academy Spring Recital', 'cancelled', 'Academy cancelled the recital. No deposit was taken.', now() - interval '100 days') returning id into b_lotus_cancel;

  ------------------------------------------------------------------ quotes (QUO-0033 .. QUO-0040)
  -- QUO-0033 converted to INV-0036 (original later voided and replaced)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0033', 'converted', c_wong, k_corp, b_bf2, t - 30, t - 16, coalesce((select body from terms where category_id = k_corp), ''), ((t - 30) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 30) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d_bf_q;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_bf_q, 0, 'Half-day Event Coverage', 1, 1800, '["4 hours coverage", "1 photographer", "150 edited photos", "Online gallery", "5 working days delivery"]'),
    (d_bf_q, 1, 'Second photographer', 1, 600, '[]');

  -- QUO-0034 declined
  insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date, terms_text, notes, sent_at, created_at)
  values ('quote', 'QUO-0034', 'declined', c_kenji, k_prod, t - 14, t, coalesce((select body from terms where category_id = k_prod), ''), 'Client chose to keep the in-house phone shots for now.', ((t - 14) + time '11:00') at time zone 'Asia/Kuala_Lumpur', ((t - 14) + time '11:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Catalogue Pro', 1, 3200, '["Up to 40 products", "Studio lighting setup", "Retouched photos", "Online gallery", "7 working days delivery"]');

  -- QUO-0035 converted to INV-0041 (Sarah platinum wedding)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0035', 'converted', c_sarah, k_wed, b_sarah_wed, t - 12, t + 2, coalesce((select body from terms where category_id = k_wed), ''), ((t - 12) + time '09:30') at time zone 'Asia/Kuala_Lumpur', ((t - 12) + time '09:30') at time zone 'Asia/Kuala_Lumpur') returning id into d_sarah_q;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_sarah_q, 0, 'Platinum Wedding', 1, 7800, '["Full-day coverage (10 hours)", "2 photographers", "600 edited photos", "Premium layflat album", "Online gallery", "Pre-wedding mini session"]');

  -- QUO-0036 sent 6 days ago (shows in Reminders), 10% early-bird discount
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, discount_type, discount_value, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0036', 'sent', c_hafiz, k_award, b_hafiz2, t - 6, t + 8, 'percent', 10, coalesce((select body from terms where category_id = k_award), ''), ((t - 6) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 6) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Gala Premium', 1, 5500, '["8 hours coverage", "2 photographers", "500 edited photos", "Red carpet and stage shots", "Online gallery"]'),
    (d, 1, 'Rush delivery', 1, 250, '[]');
  insert into document_events (document_id, label, event_date, start_time, end_time, venue) values (d, 'Awards ceremony', t + 110, '19:00', '23:00', 'KLCC Convention Centre');

  -- QUO-0037 sent 5 days ago, fixed amount discount
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, discount_type, discount_value, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0037', 'sent', c_lotus, k_dance, b_lotus3, t - 5, t + 9, 'amount', 200, coalesce((select body from terms where category_id = k_dance), ''), ((t - 5) + time '14:00') at time zone 'Asia/Kuala_Lumpur', ((t - 5) + time '14:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Recital / Showcase', 1, 3000, '["4 hours coverage", "1 photographer", "300 edited photos", "Group and solo shots", "Online gallery"]');

  -- QUO-0038 accepted (not yet invoiced... draft invoice exists)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0038', 'accepted', c_wong, k_corp, b_wong, t - 4, t + 10, coalesce((select body from terms where category_id = k_corp), ''), ((t - 4) + time '10:30') at time zone 'Asia/Kuala_Lumpur', ((t - 4) + time '10:30') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Corporate Headshots / Portrait Day', 1, 2200, '["Up to 4 hours on-site studio setup", "Up to 25 staff headshots", "1 retouched photo per person", "Online gallery"]');

  -- QUO-0039 sent yesterday (too fresh for Reminders)
  insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('quote', 'QUO-0039', 'sent', c_priya, k_eng, t - 1, t + 13, coalesce((select body from terms where category_id = k_eng), ''), ((t - 1) + time '16:00') at time zone 'Asia/Kuala_Lumpur', ((t - 1) + time '16:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Engagement Mini', 1, 1200, '["1 hour session", "1 location", "40 edited photos", "Online gallery"]'),
    (d, 1, 'Extra edited photos (per photo)', 20, 12, '[]');

  -- QUO-0040 draft
  insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date, terms_text, created_at)
  values ('quote', 'QUO-0040', 'draft', c_lotus, k_dance, t, t + 14, coalesce((select body from terms where category_id = k_dance), ''), now()) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Group Performance', 1, 1400, '["2 hours coverage", "1 photographer", "100 edited photos", "Online gallery"]');

  ------------------------------------------------------------------ freelance jobs (before invoices: some invoices link to them)
  -- Upcoming: g6, g7 (not done). Waiting: g3 (photos + payment), g5 (payment). Completed: g2, g4, and g1.
  -- g1 is the legacy case: photos Complete and paid but never ticked Done (still counts as Completed).
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes) values
    ('Lim & Co Wedding (2nd shooter)', 'Studio Lumina', '+60 12-302 2001', f_lumina, t - 150, 'PM', 'Shah Alam', '2nd Shooter', 450, true, t - 140, 'Complete', '', '') returning id into g1;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes, done, done_at) values
    ('Chen Wedding (2nd shooter)', 'Studio Lumina', '+60 12-302 2001', f_lumina, t - 95, 'PM', 'Subang Jaya', '2nd Shooter', 500, true, t - 85, 'Complete', '', '', true, t - 95) returning id into g2;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, due_date, due_time, notes, done, done_at) values
    ('Product launch event', 'BrandHaus Agency', '+60 12-302 2002', f_brand, t - 6, 'AM', 'Mont Kiara', 'Main', 800, false, null, 'Incomplete', 'Send selects by Friday', t + 2, 'PM', 'Client wants 60 edited photos for social media.', true, t - 6) returning id into g3;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes, done, done_at) values
    ('Convocation portraits', 'Campus Events', '+60 12-302 2003', f_campus, t - 40, 'AM', 'UM Campus', 'Main', 1200, true, t - 12, 'Complete', '', 'Invoiced in two payments.', true, t - 40) returning id into g4;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes, done, done_at) values
    ('Corporate dinner (2nd shooter)', 'BrandHaus Agency', '+60 12-302 2002', f_brand, t - 30, 'PM', 'Bangsar South', '2nd Shooter', 700, false, null, 'Complete', 'Chase payment', 'Agency pays 30 days after the event.', true, t - 30) returning id into g5;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes) values
    ('Graduation portraits', 'Campus Events', '+60 12-302 2003', f_campus, t + 12, 'AM', 'UM Campus', 'Main', 600, false, null, 'Incomplete', '', '') returning id into g6;
  insert into freelance_gigs (name, owner_name, owner_contact, client_id, shoot_date, shoot_time, location, shooter_role, payment_amount, paid, paid_date, photos_handover, next_action, notes) values
    ('Wedding (2nd shooter)', 'Studio Lumina', '+60 12-302 2001', f_lumina, t + 25, 'PM', 'Petaling Jaya', '2nd Shooter', 500, false, null, 'Incomplete', '', '') returning id into g7;

  ------------------------------------------------------------------ invoices (INV-0023 .. INV-0042)
  -- INV-0023 Kenji launch menu, paid in one go
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0023', 'sent', c_kenji, k_prod, b_launch, t - 225, t - 218, coalesce((select body from terms where category_id = k_prod), ''), ((t - 225) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 225) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Starter Product Pack', 1, 600, '["Up to 10 products", "White background", "Retouched photos", "Online gallery"]');
  insert into payments (document_id, paid_date, amount, method) values (d, t - 222, 600, 'Cash');

  -- INV-0024 Sarah engagement, 30/70 stages, both paid
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0024', 'sent', c_sarah, k_eng, b_sengage, t - 200, t - 150, coalesce((select body from terms where category_id = k_eng), ''), ((t - 200) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 200) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Engagement Premium', 1, 3500, '["3 hours session", "2 locations", "80 edited photos", "Printed photo book", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 30, t - 198, true), (d, 1, 'Balance', 'percent', 70, t - 150, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 198, 1050, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 152, 2450, 'DuitNow');

  -- INV-0025 Lotus group shoot, 50/50
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0025', 'sent', c_lotus, k_dance, b_lotus1, t - 175, t - 160, coalesce((select body from terms where category_id = k_dance), ''), ((t - 175) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 175) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Group Performance', 1, 1400, '["2 hours coverage", "1 photographer", "100 edited photos", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 50, t - 172, true), (d, 1, 'Balance', 'percent', 50, t - 160, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 172, 700, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 160, 700, 'Bank transfer');

  -- INV-0026 Bright Future conference, 5% discount (3800 -> 3610), 50/50
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, discount_type, discount_value, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0026', 'sent', c_wong, k_corp, b_bf1, t - 150, t - 120, 'percent', 5, coalesce((select body from terms where category_id = k_corp), ''), ((t - 150) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 150) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Full-day Conference', 1, 3800, '["8 hours coverage", "2 photographers", "400 edited photos", "Speaker, audience and networking shots", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 50, t - 148, true), (d, 1, 'Balance', 'percent', 50, t - 120, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 148, 1805, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 121, 1805, 'Bank transfer');

  -- INV-0027 Priya pre-wedding, 30/70 (2800 + album 550 = 3350)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0027', 'sent', c_priya, k_pre, b_priya_pre, t - 110, t - 80, coalesce((select body from terms where category_id = k_pre), ''), ((t - 110) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 110) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Pre-Wedding Deluxe', 1, 2800, '["Half-day session", "2 locations", "2 outfit changes", "120 edited photos", "Online gallery"]'),
    (d, 1, 'Layflat album (20 pages)', 1, 550, '[]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 30, t - 108, true), (d, 1, 'Balance', 'percent', 70, t - 80, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 108, 1005, 'DuitNow'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 81, 2345, 'Bank transfer');

  -- INV-0028 Hafiz awards night, 8% SST, single payment (2800 + 224 = 3024)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, tax_enabled, tax_rate, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0028', 'sent', c_hafiz, k_award, b_hafiz1, t - 85, t - 70, true, 8, coalesce((select body from terms where category_id = k_award), ''), ((t - 85) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 85) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Awards Night Standard', 1, 2800, '["5 hours coverage", "1 photographer", "250 edited photos", "Stage and winner shots", "Online gallery"]');
  insert into payments (document_id, paid_date, amount, method) values (d, t - 70, 3024, 'Bank transfer');

  -- INV-0029 Lotus recital, 50/50
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0029', 'sent', c_lotus, k_dance, b_lotus2, t - 60, t - 30, coalesce((select body from terms where category_id = k_dance), ''), ((t - 60) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 60) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Recital / Showcase', 1, 3000, '["4 hours coverage", "1 photographer", "300 edited photos", "Group and solo shots", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 50, t - 58, true), (d, 1, 'Balance', 'percent', 50, t - 30, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 58, 1500, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 30, 1500, 'Bank transfer');

  -- INV-0030 Aisha & Daniel wedding, 30/40/30 stages, all paid (5450)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0030', 'sent', c_aisha, k_wed, b_aisha, t - 42, t - 10, coalesce((select body from terms where category_id = k_wed), ''), ((t - 42) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 42) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Gold Wedding', 1, 4800, '["8 hours coverage", "2 photographers", "400 edited photos", "Online gallery", "Printed album (30 pages)"]'),
    (d, 1, 'Album upgrade', 1, 650, '[]');
  insert into document_events (document_id, label, event_date, start_time, end_time, venue) values
    (d, 'Solemnisation', t - 9, '10:00', '12:00', 'Masjid Putra, Putrajaya'),
    (d, 'Reception', t - 9, '19:00', '23:00', 'Grand Ballroom, Mandarin Oriental KL');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 30, t - 40, true), (d, 1, '2nd payment', 'percent', 40, t - 20, true), (d, 2, 'Balance', 'percent', 30, t - 10, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 38, 1635, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 1), t - 18, 2180, 'Bank transfer'),
    (d, (select id from payment_stages where document_id = d and position = 2), t - 1, 1635, 'DuitNow');

  -- INV-0031 freelance: Campus convocation, linked to the job, paid in two payments
  insert into documents (doc_type, number, status, client_id, category_id, gig_id, issue_date, due_date, notes, sent_at, created_at)
  values ('invoice', 'INV-0031', 'sent', f_campus, null, g4, t - 40, t - 26, 'Location: UM Campus', ((t - 40) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 40) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate) values
    (d, 0, 'Photography services — Convocation portraits (' || to_char(t - 40, 'DD Mon YYYY') || ', Main shooter)', 1, 1200);
  insert into payments (document_id, paid_date, amount, method, note) values
    (d, t - 30, 600, 'Bank transfer', 'First half'), (d, t - 12, 600, 'Bank transfer', 'Balance');

  -- INV-0032 Kenji menu shoot, cash
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0032', 'sent', c_kenji, k_prod, b_kenji1, t - 35, t - 28, coalesce((select body from terms where category_id = k_prod), ''), ((t - 35) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 35) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Brand Pack', 1, 1500, '["Up to 25 products", "Lifestyle styling shots", "Retouched photos", "Online gallery", "5 working days delivery"]');
  insert into payments (document_id, paid_date, amount, method) values (d, t - 29, 1500, 'Cash');

  -- INV-0033 Nurul pre-wedding (the parent of the overtime add-on): 30% deposit paid, balance due tomorrow
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0033', 'sent', c_nurul, k_pre, b_nurul, t - 30, t + 1, coalesce((select body from terms where category_id = k_pre), ''), ((t - 30) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 30) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d_nurul;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_nurul, 0, 'Pre-Wedding Classic', 1, 1500, '["2 hours session", "1 location", "1 outfit change", "60 edited photos", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d_nurul, 0, 'Booking deposit', 'percent', 30, t - 27, true), (d_nurul, 1, 'Balance', 'percent', 70, t + 1, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d_nurul, (select id from payment_stages where document_id = d_nurul and position = 0), t - 27, 450, 'DuitNow');

  -- INV-0034 Priya engagement: deposit paid, balance overdue
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0034', 'sent', c_priya, k_eng, b_priya_eng, t - 28, t - 5, coalesce((select body from terms where category_id = k_eng), ''), ((t - 28) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 28) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Engagement Classic', 1, 2200, '["2 hours session", "1 location", "60 edited photos", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 50, t - 26, true), (d, 1, 'Balance', 'percent', 50, t - 5, true);
  insert into payments (document_id, stage_id, paid_date, amount, method) values
    (d, (select id from payment_stages where document_id = d and position = 0), t - 26, 1100, 'Bank transfer');

  -- INV-0035 VOID: duplicate invoice issued by mistake
  insert into documents (doc_type, number, status, client_id, category_id, issue_date, due_date, terms_text, void_reason, voided_at, sent_at, created_at)
  values ('invoice', 'INV-0035', 'void', c_lotus, k_dance, t - 22, t - 15, coalesce((select body from terms where category_id = k_dance), ''), 'Duplicate invoice, issued twice by mistake', ((t - 21) + time '09:00') at time zone 'Asia/Kuala_Lumpur', ((t - 22) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 22) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate) values (d, 0, 'Group Performance', 1, 1400);

  -- INV-0036 ORIGINAL (voided, replaced by INV-0038): annual dinner without the extra hour
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, converted_from_id, void_reason, voided_at, sent_at, created_at)
  values ('invoice', 'INV-0036', 'void', c_wong, k_corp, b_bf2, t - 18, t - 4, coalesce((select body from terms where category_id = k_corp), ''), d_bf_q, 'Replaced by INV-0038', ((t - 10) + time '11:00') at time zone 'Asia/Kuala_Lumpur', ((t - 18) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 18) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d_bf_orig;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_bf_orig, 0, 'Half-day Event Coverage', 1, 1800, '["4 hours coverage", "1 photographer", "150 edited photos", "Online gallery", "5 working days delivery"]'),
    (d_bf_orig, 1, 'Second photographer', 1, 600, '[]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d_bf_orig, 0, 'Booking deposit', 'percent', 30, t - 4, true), (d_bf_orig, 1, 'Balance', 'percent', 70, t + 12, false);
  update documents set converted_to_id = d_bf_orig where id = d_bf_q;

  -- INV-0037 Kenji seasonal menu: partly paid, RM 100 goodwill credit, one payment removed
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, sent_at, created_at)
  values ('invoice', 'INV-0037', 'sent', c_kenji, k_prod, b_kenji2, t - 12, t + 2, coalesce((select body from terms where category_id = k_prod), ''), ((t - 12) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 12) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate) values (d, 0, 'Product shot', 20, 45);
  insert into payments (document_id, paid_date, amount, method, note) values (d, t - 9, 500, 'DuitNow', 'Part payment');
  insert into payments (document_id, paid_date, amount, method, note, deleted_at, deleted_reason) values
    (d, t - 10, 200, 'Cash', '', ((t - 9) + time '12:00') at time zone 'Asia/Kuala_Lumpur', 'Recorded on the wrong invoice');
  insert into document_adjustments (document_id, adj_date, amount, reason, created_at) values
    (d, t - 8, 100, 'Goodwill credit: 2 photos re-edited', ((t - 8) + time '15:00') at time zone 'Asia/Kuala_Lumpur');

  -- INV-0038 REVISION of INV-0036: extra hour added, 30/70, nothing paid yet
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, revises_id, sent_at, created_at)
  values ('invoice', 'INV-0038', 'sent', c_wong, k_corp, b_bf2, t - 10, t + 20, coalesce((select body from terms where category_id = k_corp), ''), d_bf_orig, ((t - 10) + time '11:00') at time zone 'Asia/Kuala_Lumpur', ((t - 10) + time '11:00') at time zone 'Asia/Kuala_Lumpur') returning id into d_bf_rev;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_bf_rev, 0, 'Half-day Event Coverage', 1, 1800, '["4 hours coverage", "1 photographer", "150 edited photos", "Online gallery", "5 working days delivery"]'),
    (d_bf_rev, 1, 'Second photographer', 1, 600, '[]'),
    (d_bf_rev, 2, 'Extra hour (event now runs to 11pm)', 1, 350, '[]');
  insert into document_events (document_id, label, event_date, start_time, end_time, venue) values (d_bf_rev, 'Annual dinner', t + 14, '18:30', '23:30', 'Sunway Resort Hotel');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d_bf_rev, 0, 'Booking deposit', 'percent', 30, t + 4, true), (d_bf_rev, 1, 'Balance', 'percent', 70, t + 20, false);

  -- INV-0039 freelance: BrandHaus launch, job fees + reimbursed expenses, half paid
  insert into documents (doc_type, number, status, client_id, category_id, gig_id, issue_date, due_date, notes, sent_at, created_at)
  values ('invoice', 'INV-0039', 'sent', f_brand, null, g3, t - 5, t + 2, 'Location: Mont Kiara', ((t - 5) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 5) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate) values
    (d, 0, 'Photography services — Product launch event (' || to_char(t - 6, 'DD Mon YYYY') || ', Main shooter)', 1, 800),
    (d, 1, 'Toll - ' || to_char(t - 6, 'DD Mon'), 1, 15.60),
    (d, 2, 'Petrol - ' || to_char(t - 6, 'DD Mon'), 1, 42.00),
    (d, 3, 'Parking - ' || to_char(t - 6, 'DD Mon'), 1, 9.00);
  insert into payments (document_id, paid_date, amount, method, note) values (d, t - 2, 400, 'Bank transfer', 'Deposit');
  insert into expenses (spent_date, amount, category, vendor, note, gig_id, reimbursable, billed_document_id) values
    (t - 6, 15.60, 'Travel', 'Toll', 'Highway toll to Mont Kiara', g3, true, d),
    (t - 6, 42.00, 'Travel', 'Petrol', 'Fuel for the launch event', g3, true, d),
    (t - 6, 9.00, 'Travel', 'Parking', 'Event parking', g3, true, d),
    (t - 5, 8.00, 'Travel', 'Parking', 'Second day pickup, not billed yet', g3, true, null);

  -- INV-0040 ADD-ON to INV-0033: overtime 2 x RM 100 (combined RM 1,700)
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, parent_id, sent_at, created_at)
  values ('invoice', 'INV-0040', 'sent', c_nurul, k_pre, b_nurul, t - 4, t + 3, '', d_nurul, ((t - 4) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 4) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d;
  insert into document_items (document_id, position, description, qty, rate) values (d, 0, 'Overtime (per hour)', 2, 100);

  -- INV-0041 Sarah platinum wedding from QUO-0035: 30/40/30, deposit due this week
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, terms_text, converted_from_id, sent_at, created_at)
  values ('invoice', 'INV-0041', 'sent', c_sarah, k_wed, b_sarah_wed, t - 3, t + 38, coalesce((select body from terms where category_id = k_wed), ''), d_sarah_q, ((t - 3) + time '10:00') at time zone 'Asia/Kuala_Lumpur', ((t - 3) + time '10:00') at time zone 'Asia/Kuala_Lumpur') returning id into d_sarah_inv;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d_sarah_inv, 0, 'Platinum Wedding', 1, 7800, '["Full-day coverage (10 hours)", "2 photographers", "600 edited photos", "Premium layflat album", "Online gallery", "Pre-wedding mini session"]');
  insert into document_events (document_id, label, event_date, start_time, end_time, venue) values (d_sarah_inv, 'Wedding day', t + 45, '11:00', '22:00', 'Putrajaya Marriott');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d_sarah_inv, 0, 'Booking deposit', 'percent', 30, t + 6, true), (d_sarah_inv, 1, '2nd payment', 'percent', 40, t + 30, false), (d_sarah_inv, 2, 'Balance', 'percent', 30, t + 38, false);
  update documents set converted_to_id = d_sarah_inv where id = d_sarah_q;

  -- INV-0042 DRAFT for the accepted headshots quote: RM 200 off, 50/50 stages
  insert into documents (doc_type, number, status, client_id, category_id, booking_id, issue_date, due_date, discount_type, discount_value, terms_text, created_at)
  values ('invoice', 'INV-0042', 'draft', c_wong, k_corp, b_wong, t, t + 7, 'amount', 200, coalesce((select body from terms where category_id = k_corp), ''), now()) returning id into d;
  insert into document_items (document_id, position, description, qty, rate, inclusions) values
    (d, 0, 'Corporate Headshots / Portrait Day', 1, 2200, '["Up to 4 hours on-site studio setup", "Up to 25 staff headshots", "1 retouched photo per person", "Online gallery"]');
  insert into payment_stages (document_id, position, label, amount_type, amount_value, due_date, issued) values
    (d, 0, 'Booking deposit', 'percent', 50, t + 7, false), (d, 1, 'Balance', 'percent', 50, t + 10, false);

  ------------------------------------------------------------------ booking costs
  insert into booking_costs (booking_id, vendor_id, kind, payee, role, description, amount, due_date, paid, paid_date) values
    (b_launch, v_lina, 'editor', 'Lina Chong', 'Editor', 'Retouching', 180, null, true, t - 212),
    (b_sengage, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Engagement session', 200, null, true, t - 190),
    (b_sengage, v_raj, 'vendor', 'Raj Albums', 'Album printing', 'Photo book', 320, null, true, t - 170),
    (b_lotus1, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Group shoot', 250, null, true, t - 165),
    (b_bf1, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Conference day', 500, null, true, t - 140),
    (b_bf1, v_lina, 'editor', 'Lina Chong', 'Editor', 'Culling and edit', 450, null, true, t - 125),
    (b_priya_pre, v_lina, 'editor', 'Lina Chong', 'Editor', 'Retouching', 300, null, true, t - 90),
    (b_priya_pre, v_raj, 'vendor', 'Raj Albums', 'Album printing', 'Layflat album, 20 pages', 450, t - 5, true, t - 12),
    (b_hafiz1, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Awards night', 600, null, true, t - 78),
    (b_hafiz1, v_lina, 'editor', 'Lina Chong', 'Editor', 'Culling and edit', 400, null, true, t - 66),
    (b_lotus2, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Recital day', 400, null, true, t - 52),
    (b_kenji1, v_lina, 'editor', 'Lina Chong', 'Editor', 'Retouching', 250, null, true, t - 18),
    (b_aisha, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Wedding day', 500, null, true, t - 5),
    (b_aisha, v_lina, 'editor', 'Lina Chong', 'Editor', 'Culling and edit', 600, t + 7, false, null),
    (b_aisha, v_raj, 'vendor', 'Raj Albums', 'Album printing', 'Linen cover album, 30 pages', 900, t + 30, false, null),
    (b_priya_eng, v_sky, 'vendor', 'SkyView Drone', 'Drone operator', 'Aerial shots', 300, t + 3, false, null),
    (b_nurul, v_lina, 'editor', 'Lina Chong', 'Editor', 'Culling and edit', 250, t + 10, false, null),
    (b_kenji2, v_lina, 'editor', 'Lina Chong', 'Editor', 'Retouching', 150, t + 4, false, null),
    (b_sarah_wed, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Wedding day', 600, t + 46, false, null),
    (b_sarah_wed, v_sky, 'vendor', 'SkyView Drone', 'Drone operator', 'Venue aerials', 400, t + 46, false, null),
    (b_wong, v_farid, 'freelancer', 'Farid Azmi', '2nd shooter', 'Headshot day assistant', 300, t + 4, false, null);

  ------------------------------------------------------------------ expenses
  -- monthly software subscription, last 8 months
  insert into expenses (spent_date, amount, category, vendor, note, receipt_note)
  select t - (i * 30 + 6), 55.00, 'Software', 'Photo Editing Suite', 'Monthly subscription', 'Emailed receipt' from generate_series(0, 7) i;
  insert into expenses (spent_date, amount, category, vendor, note, receipt_note, booking_id) values
    (t - 232, 1850.00, 'Gear', 'Demo Camera Shop', '35mm f1.4 lens', 'Invoice in the gear folder', null),
    (t - 190, 480.00, 'Insurance', 'Demo Insurance Berhad', 'Annual equipment insurance', '', null),
    (t - 170, 95.00, 'Travel', 'Petrol', 'Lotus group shoot, fuel and parking', '', b_lotus1),
    (t - 146, 65.00, 'Travel', 'Toll and parking', 'Bright Future conference', '', b_bf1),
    (t - 120, 2400.00, 'Gear', 'Demo Camera Shop', 'Second camera body', 'Paper receipt in the blue folder', null),
    (t - 105, 150.00, 'Marketing', 'Social Ads', 'Instagram ads, pre-wedding season', '', null),
    (t - 96, 300.00, 'Studio/Rent', 'Studio Space Demo', 'Product day studio hire', '', null),
    (t - 82, 120.00, 'Props', 'Craft Corner', 'Backdrops and flat-lay props', '', null),
    (t - 60, 260.00, 'Printing/Albums', 'Raj Albums', 'Sample album for the showroom', '', null),
    (t - 57, 48.00, 'Travel', 'Petrol and parking', 'Lotus recital', '', b_lotus2),
    (t - 45, 85.00, 'Gear', 'Demo Camera Shop', 'Spare batteries and memory cards', '', null),
    (t - 30, 520.00, 'Gear', 'Demo Camera Shop', 'Speedlight flash', '', null),
    (t - 28, 200.00, 'Marketing', 'Social Ads', 'Instagram ads, wedding season', '', null),
    (t - 18, 25.00, 'Travel', 'Parking', 'Putrajaya parking', '', b_aisha),
    (t - 14, 40.00, 'Studio/Rent', 'Cafe Co-working Demo', 'Client meeting room', '', null),
    (t - 9, 60.00, 'Other', 'Demo Stationery', 'Contracts and folders', '', null),
    (t - 40, 55.00, 'Travel', 'Petrol', 'Fuel to UM Campus (own cost, not billed)', '', null);
  update expenses set gig_id = g4 where spent_date = t - 40 and vendor = 'Petrol';
end $$;

-- 6. Audit log (Settings -> Activity log). Document ids are looked up by number.
insert into audit_log (at, actor_email, action, entity_type, entity_id, doc_number, summary, before, after)
select (((now() at time zone 'Asia/Kuala_Lumpur')::date + a.days) + a.tm) at time zone 'Asia/Kuala_Lumpur', 'demo@demostudio.example', a.action, a.etype,
       (select id from documents where number = a.num), a.num, a.summary, a.before::jsonb, a.after::jsonb
from (values
  (-225, time '10:02', 'document.created', 'document', 'INV-0023', 'Created invoice INV-0023 (RM 600.00)', null, null),
  (-225, time '10:05', 'document.sent', 'document', 'INV-0023', 'Marked invoice INV-0023 as sent (RM 600.00)', null, null),
  (-222, time '14:20', 'payment.added', 'payment', 'INV-0023', 'Payment of RM 600.00 recorded on INV-0023 (Cash)', null, null),
  (-85, time '10:02', 'document.sent', 'document', 'INV-0028', 'Marked invoice INV-0028 as sent (RM 3,024.00)', null, null),
  (-70, time '16:10', 'payment.added', 'payment', 'INV-0028', 'Payment of RM 3,024.00 recorded on INV-0028 (Bank transfer)', null, null),
  (-42, time '10:03', 'document.sent', 'document', 'INV-0030', 'Marked invoice INV-0030 as sent (RM 5,450.00)', null, null),
  (-38, time '11:15', 'payment.added', 'payment', 'INV-0030', 'Payment of RM 1,635.00 recorded on INV-0030 (Bank transfer)', null, null),
  (-30, time '09:40', 'document.sent', 'document', 'INV-0033', 'Marked invoice INV-0033 as sent (RM 1,500.00)', null, null),
  (-30, time '10:00', 'document.created', 'document', 'QUO-0033', 'Created quote QUO-0033 (RM 2,400.00)', null, null),
  (-28, time '10:04', 'document.sent', 'document', 'INV-0034', 'Marked invoice INV-0034 as sent (RM 2,200.00)', null, null),
  (-27, time '13:30', 'payment.added', 'payment', 'INV-0033', 'Payment of RM 450.00 recorded on INV-0033 (DuitNow)', null, null),
  (-26, time '12:10', 'payment.added', 'payment', 'INV-0034', 'Payment of RM 1,100.00 recorded on INV-0034 (Bank transfer)', null, null),
  (-22, time '10:01', 'document.sent', 'document', 'INV-0035', 'Marked invoice INV-0035 as sent (RM 1,400.00)', null, null),
  (-21, time '09:00', 'document.voided', 'document', 'INV-0035', 'Voided invoice INV-0035: Duplicate invoice, issued twice by mistake', '{"status":"sent"}', '{"status":"void","reason":"Duplicate invoice, issued twice by mistake"}'),
  (-18, time '10:00', 'document.created', 'document', 'INV-0036', 'Created invoice INV-0036 from quote QUO-0033', '{"quote":"QUO-0033"}', null),
  (-18, time '10:02', 'document.sent', 'document', 'INV-0036', 'Marked invoice INV-0036 as sent (RM 2,400.00)', null, null),
  (-12, time '10:03', 'document.sent', 'document', 'INV-0037', 'Marked invoice INV-0037 as sent (RM 900.00)', null, null),
  (-10, time '10:30', 'payment.added', 'payment', 'INV-0037', 'Payment of RM 200.00 recorded on INV-0037 (Cash)', null, null),
  (-10, time '10:45', 'document.revised', 'document', 'INV-0038', 'Created revised invoice INV-0038 from INV-0036', '{"document":"INV-0036"}', '{"document":"INV-0038"}'),
  (-10, time '11:00', 'document.sent', 'document', 'INV-0038', 'Marked invoice INV-0038 as sent (RM 2,750.00)', null, null),
  (-10, time '11:00', 'document.voided', 'document', 'INV-0036', 'Voided invoice INV-0036: Replaced by INV-0038', '{"status":"sent"}', '{"status":"void","reason":"Replaced by INV-0038"}'),
  (-9, time '12:00', 'payment.deleted', 'payment', 'INV-0037', 'Removed payment of RM 200.00 from INV-0037: Recorded on the wrong invoice', null, null),
  (-9, time '12:05', 'payment.added', 'payment', 'INV-0037', 'Payment of RM 500.00 recorded on INV-0037 (DuitNow)', null, null),
  (-8, time '15:00', 'adjustment.added', 'adjustment', 'INV-0037', 'Credit of RM 100.00 on INV-0037: Goodwill credit: 2 photos re-edited', '{"balance":400}', '{"balance":300,"amount":100,"reason":"Goodwill credit: 2 photos re-edited"}'),
  (-5, time '10:02', 'document.sent', 'document', 'INV-0039', 'Marked invoice INV-0039 as sent (RM 866.60)', null, null),
  (-4, time '10:00', 'addon.created', 'document', 'INV-0040', 'Created add-on INV-0040 to INV-0033: Overtime (per hour) (RM 200.00)', null, null),
  (-4, time '10:02', 'document.sent', 'document', 'INV-0040', 'Marked invoice INV-0040 as sent (RM 200.00)', null, null),
  (-3, time '10:00', 'document.created', 'document', 'INV-0041', 'Created invoice INV-0041 from quote QUO-0035', '{"quote":"QUO-0035"}', null),
  (-3, time '10:02', 'document.sent', 'document', 'INV-0041', 'Marked invoice INV-0041 as sent (RM 7,800.00)', null, null),
  (-2, time '15:20', 'payment.added', 'payment', 'INV-0039', 'Payment of RM 400.00 recorded on INV-0039 (Bank transfer)', null, null),
  (0, time '09:10', 'document.created', 'document', 'INV-0042', 'Created invoice INV-0042 (RM 2,000.00)', null, null)
) as a(days, tm, action, etype, num, summary, before, after);

-- 7. Counters: the next invoice is INV-0043, the next quote QUO-0041
insert into counters (key, value) values ('invoice', 42), ('quote', 40)
  on conflict (key) do update set value = excluded.value;
