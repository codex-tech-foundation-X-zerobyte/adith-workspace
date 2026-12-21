-- Telegram alerts for the Super monitor (Samuel, 21 Dec 2026: "that telegram
-- bot connection we dey for the dex console" — same pattern as Dex Monitor).
-- One HQ channel: the bot token is stored AES-256-GCM encrypted server-side
-- (see src/lib/telegramAlerts.ts); only a masked hint is ever shown again.
-- The table is server-only: no anon/authenticated access at all, the app
-- reads and writes it with the service key after checking HQ access.
create table if not exists public.monitor_alert_channels (
  id int primary key check (id = 1),
  bot_name text check (bot_name is null or char_length(bot_name) <= 80),
  telegram_chat_id text not null check (char_length(telegram_chat_id) between 1 and 40),
  token_ciphertext text not null,
  token_hint text not null,
  alert_down boolean not null default true,
  alert_recovery boolean not null default true,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.monitor_alert_channels enable row level security;
revoke all on public.monitor_alert_channels from anon, authenticated;
