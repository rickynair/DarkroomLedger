-- v1.8: store the chosen UI theme on the account so it follows the owner across devices.
-- Additive and safe to re-run. Existing data is untouched.
alter table users add column if not exists theme text not null default 'darkroom';
