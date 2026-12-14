-- Dex client auto-registration sync for console apps. Additive only.
-- Console apps are upserted into Dex (POST /api/service/clients/upsert) on
-- create/update/rotate/enable/disable and removed on delete. These columns
-- record the last sync outcome so the console can show an honest badge and
-- offer a retry. Existing rows default to 'pending' (never synced yet).
alter table public.dev_apps
  add column if not exists dex_sync_status text not null default 'pending'
    check (dex_sync_status in ('synced','pending','failed')),
  add column if not exists dex_sync_error text,
  add column if not exists dex_synced_at timestamptz;
create index if not exists dev_apps_dex_sync_idx on public.dev_apps(dex_sync_status);
