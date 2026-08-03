-- Shift Happens — Postgres schema (Neon / Railway / any Postgres)
create extension if not exists "pgcrypto";

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text not null default '',
  avatar_url text,
  hospital text,
  unit text,
  invite_code text not null unique,
  push_subscription jsonb,
  default_share_granularity text not null default 'full'
    check (default_share_granularity in ('full', 'busy_free')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists shift_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users (id) on delete cascade,
  key text not null,
  label text not null,
  is_off boolean not null default false,
  default_start time,
  default_end time,
  color text not null default '#3d8b7a',
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists shift_types_system_key_idx
  on shift_types (key)
  where user_id is null;

create unique index if not exists shift_types_user_key_idx
  on shift_types (user_id, key)
  where user_id is not null;

-- Screenshot legend: purple=nights, green=vacation, blue=day/education
insert into shift_types (user_id, key, label, is_off, default_start, default_end, color, is_system)
select * from (values
  (null::uuid, 'day', 'Day', false, '07:00'::time, '19:00'::time, '#2563eb', true),
  (null::uuid, 'evening', 'Evening', false, '15:00'::time, '23:00'::time, '#e9c46a', true),
  (null::uuid, 'night', 'Night', false, '19:00'::time, '07:00'::time, '#7c3aed', true),
  (null::uuid, 'mid', 'Mid', false, '11:00'::time, '23:00'::time, '#0ea5e9', true),
  (null::uuid, 'off', 'Off', true, null::time, null::time, '#94a3b8', true),
  (null::uuid, 'on_call', 'On-call', false, '07:00'::time, '07:00'::time, '#e76f51', true),
  (null::uuid, 'vacation', 'Vacation', true, null::time, null::time, '#16a34a', true),
  (null::uuid, 'sick', 'Sick', true, null::time, null::time, '#f43f5e', true),
  (null::uuid, 'education', 'Education/CE', false, '08:00'::time, '16:00'::time, '#3b82f6', true),
  (null::uuid, 'custom', 'Custom', false, '07:00'::time, '19:00'::time, '#6c757d', true)
) as v(user_id, key, label, is_off, default_start, default_end, color, is_system)
where not exists (select 1 from shift_types st where st.key = v.key and st.user_id is null);

-- Keep legend colors in sync if types already existed
update shift_types set color = '#2563eb' where key = 'day' and is_system = true and user_id is null;
update shift_types set color = '#7c3aed' where key = 'night' and is_system = true and user_id is null;
update shift_types set color = '#16a34a' where key = 'vacation' and is_system = true and user_id is null;
update shift_types set color = '#3b82f6' where key = 'education' and is_system = true and user_id is null;

create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  date date not null,
  shift_type_id uuid not null references shift_types (id),
  start_time time,
  end_time time,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

create index if not exists shifts_user_date_range_idx on shifts (user_id, date);

create table if not exists friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references users (id) on delete cascade,
  addressee_id uuid not null references users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

create index if not exists friendships_addressee_idx on friendships (addressee_id, status);
create index if not exists friendships_requester_idx on friendships (requester_id, status);

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references users (id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists schedule_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users (id) on delete cascade,
  friend_id uuid references users (id) on delete cascade,
  group_id uuid references groups (id) on delete cascade,
  granularity text not null default 'full'
    check (granularity in ('full', 'busy_free', 'hidden')),
  created_at timestamptz not null default now(),
  check (
    (friend_id is not null and group_id is null)
    or (friend_id is null and group_id is not null)
  )
);

create unique index if not exists schedule_shares_friend_idx
  on schedule_shares (owner_id, friend_id)
  where friend_id is not null;

create unique index if not exists schedule_shares_group_idx
  on schedule_shares (owner_id, group_id)
  where group_id is not null;

create table if not exists shift_color_prefs (
  user_id uuid not null references users (id) on delete cascade,
  shift_type_id uuid not null references shift_types (id) on delete cascade,
  color text not null,
  primary key (user_id, shift_type_id)
);
