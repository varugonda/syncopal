create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  kind text not null check (kind in ('feature', 'bug')),
  message text not null,
  path text,
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_idx
  on feedback (created_at desc);
