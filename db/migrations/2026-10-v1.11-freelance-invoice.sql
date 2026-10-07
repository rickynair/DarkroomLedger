-- v1.11 freelance-invoice: an invoice can be raised for a freelance job
alter table documents add column if not exists gig_id int references freelance_gigs(id) on delete set null;
create index if not exists documents_gig on documents(gig_id);

-- freelance job expenses (tolls, petrol...): an expense belongs to a booking OR a job, never both
alter table expenses add column if not exists gig_id int references freelance_gigs(id) on delete set null;
alter table expenses add column if not exists reimbursable boolean not null default false;
alter table expenses add column if not exists billed_document_id int references documents(id) on delete set null;
create index if not exists expenses_gig on expenses(gig_id);
create index if not exists expenses_billed on expenses(billed_document_id);
