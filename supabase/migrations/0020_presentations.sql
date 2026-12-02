-- Presentation room: slide decks that HQ presents from. Broadcasting to an audience is done in the Live studio.
create table public.presentations (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  -- [{ "title": "...", "subtitle": "...", "notes": "..." }], at most 60 slides
  slides jsonb not null default '[]' check (jsonb_typeof(slides) = 'array' and jsonb_array_length(slides) <= 60),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.presentations enable row level security;
create policy presentations_hq on public.presentations for all to authenticated using (public.is_hq()) with check (public.is_hq());
revoke all on public.presentations from anon;
