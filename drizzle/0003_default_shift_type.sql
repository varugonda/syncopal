alter table users
  add column if not exists default_shift_type_id uuid references shift_types (id) on delete set null;
