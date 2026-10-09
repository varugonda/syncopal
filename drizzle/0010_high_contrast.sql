alter table users
  add column if not exists high_contrast boolean not null default false;
