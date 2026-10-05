-- v1.9 pwa-security: login throttling (state in the DB so it works on serverless) and session revocation.
-- Additive and safe to re-run.
create table if not exists login_attempts (
  key text primary key,            -- 'email:<address>' or 'ip:<address>'
  count int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table users add column if not exists token_version int not null default 0;
