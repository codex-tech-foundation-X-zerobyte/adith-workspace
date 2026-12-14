-- ADITH launch waitlist + giveaway, merged into the workspace.
-- Tables live in the workspace Supabase project alongside everything else.
create table if not exists public.giveaway_waitlist (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  email text not null unique check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (char_length(phone) <= 30),
  points int not null default 100 check (points >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.giveaway_cards (
  id uuid primary key default gen_random_uuid(),
  amount int not null check (amount > 0),
  pin text not null,
  used boolean not null default false,
  winner_email text,
  created_at timestamptz not null default now()
);
create table if not exists public.giveaway_wins (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  prize text not null,
  created_at timestamptz not null default now()
);
alter table public.giveaway_waitlist enable row level security;
alter table public.giveaway_cards enable row level security;
alter table public.giveaway_wins enable row level security;
-- Public may join the waitlist; nobody public may read it back.
drop policy if exists waitlist_join on public.giveaway_waitlist;
create policy waitlist_join on public.giveaway_waitlist
  for insert to anon, authenticated with check (true);
-- Cards (PINs) and wins: no public access at all. Team manages via dashboard/service role.
-- A server function should dispense PINs atomically before real prizes go live.
