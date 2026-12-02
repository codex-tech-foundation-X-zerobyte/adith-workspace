-- Live page: viewers ask questions; the team approves them before they show on the public page.
create table public.live_questions (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references public.live_streams(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 3 and 300),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.live_questions (stream_id, created_at);
alter table public.live_questions enable row level security;
create policy lq_ask on public.live_questions for insert to anon, authenticated
  with check (not approved and exists (select 1 from public.live_streams s where s.id = stream_id and s.is_public));
create policy lq_read on public.live_questions for select to anon, authenticated
  using ((approved and exists (select 1 from public.live_streams s where s.id = stream_id and s.is_public)) or public.is_hq());
create policy lq_hq_update on public.live_questions for update to authenticated using (public.is_hq()) with check (public.is_hq());
create policy lq_hq_delete on public.live_questions for delete to authenticated using (public.is_hq());
revoke update, delete on public.live_questions from anon;
