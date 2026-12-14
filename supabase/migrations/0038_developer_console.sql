-- ADITH developer console (beta). Additive only.
-- Developers sign in with Dex; the console API verifies the Dex ID token
-- server-side and uses the service role with ownership checks on every query.
-- RLS is enabled with no public policies: anon/authenticated cannot read or
-- write these tables directly.
create table if not exists public.dev_profiles (
  dex_sub text primary key,
  email text,
  name text,
  plan text not null default 'free_beta' check (plan in ('free_beta','pro','business')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create table if not exists public.dev_apps (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null references public.dev_profiles(dex_sub) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 300),
  logo_url text check (char_length(logo_url) <= 500),
  homepage_url text check (char_length(homepage_url) <= 500),
  redirect_urls text[] not null default '{}',
  client_id text not null unique,
  client_secret_hash text not null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.dev_api_keys (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.dev_apps(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  environment text not null default 'test' check (environment in ('test','live')),
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{events:write,usage:read}',
  status text not null default 'active' check (status in ('active','revoked')),
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table if not exists public.dev_webhooks (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.dev_apps(id) on delete cascade,
  url text not null check (char_length(url) <= 500),
  events text[] not null default '{ping}',
  secret_hash text not null,
  secret_prefix text not null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);
create table if not exists public.dev_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.dev_webhooks(id) on delete cascade,
  app_id uuid not null references public.dev_apps(id) on delete cascade,
  event text not null,
  payload jsonb not null default '{}',
  status_code int,
  ok boolean not null default false,
  error text,
  attempts int not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists public.dev_team_members (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null references public.dev_profiles(dex_sub) on delete cascade,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+[.][^@\s]+$'),
  member_sub text,
  role text not null default 'developer' check (role in ('admin','developer','viewer')),
  status text not null default 'invited' check (status in ('invited','active')),
  created_at timestamptz not null default now(),
  unique (owner_sub, email)
);
create table if not exists public.dev_usage_events (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.dev_apps(id) on delete cascade,
  event text not null check (char_length(event) between 1 and 80),
  user_ref text check (char_length(user_ref) <= 200),
  environment text not null default 'test' check (environment in ('test','live')),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.dev_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_sub text not null,
  owner_sub text not null,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists dev_apps_owner_idx on public.dev_apps(owner_sub);
create index if not exists dev_keys_app_idx on public.dev_api_keys(app_id);
create index if not exists dev_webhooks_app_idx on public.dev_webhooks(app_id);
create index if not exists dev_deliveries_app_idx on public.dev_webhook_deliveries(app_id, created_at desc);
create index if not exists dev_usage_app_time_idx on public.dev_usage_events(app_id, created_at desc);
create index if not exists dev_audit_owner_idx on public.dev_audit_log(owner_sub, created_at desc);
alter table public.dev_profiles enable row level security;
alter table public.dev_apps enable row level security;
alter table public.dev_api_keys enable row level security;
alter table public.dev_webhooks enable row level security;
alter table public.dev_webhook_deliveries enable row level security;
alter table public.dev_team_members enable row level security;
alter table public.dev_usage_events enable row level security;
alter table public.dev_audit_log enable row level security;
