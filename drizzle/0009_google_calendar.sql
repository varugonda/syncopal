-- Timezone plus Google Calendar connection. Refresh token is stored encrypted.
alter table users
  add column if not exists timezone text,
  add column if not exists google_refresh_token text,
  add column if not exists google_calendar_id text,
  add column if not exists google_account_email text,
  add column if not exists google_sync_error text;

alter table shifts
  add column if not exists google_event_id text;
