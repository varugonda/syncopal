-- Optional day assignment (charge, preceptor, etc.) shown as an abbreviation on the calendar.
alter table shifts
  add column if not exists assignment text;
