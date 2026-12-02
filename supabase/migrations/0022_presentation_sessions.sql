-- Presentation room, live: a presenter drives a stage and everyone allowed to watch sees it change in real time.
-- Decks (0020) stay as saved slide sets; a session starts from one or from nothing.
create table public.presentation_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  presenter_id uuid not null references auth.users(id) on delete cascade,
  -- null = the whole group (anyone on staff); otherwise only staff of that company
  company_id uuid references public.companies(id) on delete cascade,
  deck_id uuid references public.presentations(id) on delete set null,
  status text not null default 'live' check (status in ('live','ended')),
  -- { tab: slides|dashboard|browser|console, n: slide number, slides: [{title, subtitle}], url: https address, lines: [text] }  (notes are never stored here)
  state jsonb not null default '{"tab":"slides","n":0,"slides":[],"url":"","lines":[]}' check (pg_column_size(state) < 200000),
  state_version int not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
create index presentation_sessions_status on public.presentation_sessions (status, started_at desc);
alter table public.presentation_sessions enable row level security;

create function public.is_any_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role in ('group_owner','group_admin','company_admin','manager','member'));
$$;
revoke all on function public.is_any_staff from public, anon;
grant execute on function public.is_any_staff to authenticated;

create policy ps_read on public.presentation_sessions for select to authenticated
  using (presenter_id = auth.uid() or public.is_hq() or (company_id is null and public.is_any_staff()) or (company_id is not null and public.is_staff(company_id)));
create policy ps_start on public.presentation_sessions for insert to authenticated
  with check (presenter_id = auth.uid() and (public.is_hq() or (company_id is not null and public.is_company_admin(company_id))));
create policy ps_drive on public.presentation_sessions for update to authenticated using (presenter_id = auth.uid()) with check (presenter_id = auth.uid());
create policy ps_remove on public.presentation_sessions for delete to authenticated using (presenter_id = auth.uid() or public.is_hq());
revoke all on public.presentation_sessions from anon;

-- changes reach watchers live (row security still decides who receives them)
do $$ begin alter publication supabase_realtime add table public.presentation_sessions; exception when others then null; end $$;
