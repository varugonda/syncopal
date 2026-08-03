create table if not exists shift_time_prefs (
  user_id uuid not null references users(id) on delete cascade,
  shift_type_id uuid not null references shift_types(id) on delete cascade,
  default_start time,
  default_end time,
  primary key (user_id, shift_type_id)
);
