-- v2.2 freelance done (the Done tick on a freelance job). Additive: two columns, no existing row is edited.
-- Rollback (only if ever needed; loses the Done ticks): alter table freelance_gigs drop column if exists done, drop column if exists done_at;
alter table freelance_gigs add column if not exists done boolean not null default false;
alter table freelance_gigs add column if not exists done_at date;
