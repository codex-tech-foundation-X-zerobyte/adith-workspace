-- Giveaway fixes (Samuel, 14 Dec 2026): server-verified game-task credits,
-- player-vs-player Rock Paper Scissors with presence + invites. Additive only.
create table if not exists public.giveaway_game_plays (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  game text not null check (game in ('cards','spin','rps','rps-pvp')),
  result text not null default 'played' check (result in ('played','won','lost','draw')),
  created_at timestamptz not null default now()
);
create index if not exists giveaway_game_plays_email_time on public.giveaway_game_plays (email, created_at desc);
create table if not exists public.giveaway_task_credits (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  task_id text not null,
  day date not null default current_date,
  points int not null,
  created_at timestamptz not null default now(),
  unique (email, task_id, day)
);
create table if not exists public.giveaway_presence (
  email text primary key,
  name text not null,
  last_seen timestamptz not null default now()
);
create table if not exists public.giveaway_rps_matches (
  id uuid primary key default gen_random_uuid(),
  challenger_email text not null,
  challenger_name text not null,
  opponent_email text not null,
  opponent_name text not null,
  bet int not null check (bet >= 10 and bet <= 10000),
  status text not null default 'invited' check (status in ('invited','accepted','declined','completed','expired','cancelled')),
  challenger_choice text check (challenger_choice in ('rock','paper','scissors')),
  opponent_choice text check (opponent_choice in ('rock','paper','scissors')),
  winner_email text,
  escrowed boolean not null default false,
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists giveaway_rps_matches_players on public.giveaway_rps_matches (challenger_email, opponent_email, status);
alter table public.giveaway_game_plays enable row level security;
alter table public.giveaway_task_credits enable row level security;
alter table public.giveaway_presence enable row level security;
alter table public.giveaway_rps_matches enable row level security;
-- No public policies: service-role server actions only.
