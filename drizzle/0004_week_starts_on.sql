alter table users
  add column if not exists week_starts_on text not null default 'sunday';

alter table users
  drop constraint if exists users_week_starts_on_check;

alter table users
  add constraint users_week_starts_on_check
  check (week_starts_on in ('sunday', 'monday'));
