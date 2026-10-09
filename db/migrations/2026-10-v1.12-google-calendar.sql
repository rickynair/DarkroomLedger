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
