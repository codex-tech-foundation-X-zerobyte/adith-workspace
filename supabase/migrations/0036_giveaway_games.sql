-- Giveaway games upgrade (Samuel, 14 Dec 2026): prize pool (airtime/data/cash
-- min 1000, Zerobyte discounts, separate launch-day pool), win tracking with
-- status, task proof uploads for verification. Additive only.
create table if not exists public.giveaway_prizes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('airtime','data','cash','discount')),
  amount int not null check (amount > 0),
  label text not null,
  code text,
  pool text not null default 'regular' check (pool in ('regular','launch')),
  used boolean not null default false,
  winner_email text,
  created_at timestamptz not null default now()
);
alter table public.giveaway_wins add column if not exists status text not null default 'pending';
alter table public.giveaway_wins add column if not exists game text;
alter table public.giveaway_wins add column if not exists prize_id uuid references public.giveaway_prizes(id);
create table if not exists public.giveaway_task_proofs (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text,
  task_id text not null,
  points int not null default 0,
  image text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
alter table public.giveaway_prizes enable row level security;
alter table public.giveaway_task_proofs enable row level security;
-- No public policies: prize codes and proof images are service-role only.
-- Leaderboard reads name+points from giveaway_waitlist via server action.
