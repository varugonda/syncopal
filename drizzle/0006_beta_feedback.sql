-- BETA: temporary feedback store for beta testing. Drop when removing src/beta/.
create table if not exists beta_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  image_bytes bytea,
  image_mime text,
  created_at timestamptz not null default now()
);

create index if not exists beta_feedback_kind_created_idx
  on beta_feedback (kind, created_at desc);

alter table beta_feedback add column if not exists image_bytes bytea;
alter table beta_feedback add column if not exists image_mime text;
