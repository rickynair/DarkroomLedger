-- v1.10 client-kinds: a client is either one of my own projects ('own') or someone who hires me to shoot ('freelance').
-- Additive and safe to re-run. Existing clients become 'own'.
alter table clients add column if not exists kind text not null default 'own';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_kind_check') then
    alter table clients add constraint clients_kind_check check (kind in ('own','freelance'));
  end if;
end $$;
alter table clients add column if not exists notes text;
alter table clients add column if not exists contact_person text;  -- freelance clients: who at the company I deal with
create index if not exists clients_kind on clients(kind);
alter table freelance_gigs add column if not exists client_id int references clients(id) on delete set null;
create index if not exists freelance_gigs_client on freelance_gigs(client_id);
