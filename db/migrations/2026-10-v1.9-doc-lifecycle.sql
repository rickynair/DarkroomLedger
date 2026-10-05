-- v1.9 doc-lifecycle: void, revised + add-on invoices, credits/adjustments, payment soft-delete, audit log.
-- Additive and safe to re-run.
alter table documents add column if not exists void_reason text;
alter table documents add column if not exists voided_at timestamptz;
alter table documents add column if not exists revises_id int references documents(id) on delete set null;
alter table documents add column if not exists parent_id int references documents(id) on delete set null;
create index if not exists documents_parent on documents(parent_id);
create index if not exists documents_revises on documents(revises_id);

alter table payments add column if not exists deleted_at timestamptz;
alter table payments add column if not exists deleted_reason text;

-- Credit / adjustment recorded on an invoice. `amount` is the credited amount (positive); it reduces the balance.
create table if not exists document_adjustments (
  id serial primary key,
  document_id int not null references documents(id) on delete cascade,
  adj_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists document_adjustments_doc on document_adjustments(document_id);

create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_email text,
  action text not null,
  entity_type text not null,
  entity_id int,
  doc_number text,
  summary text not null default '',
  before jsonb,
  after jsonb
);
create index if not exists audit_log_at on audit_log(at desc, id desc);
create index if not exists audit_log_doc on audit_log(doc_number);
