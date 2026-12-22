
-- Project introductions (Samuel, 22 Dec 2026): a company registers a project
-- privately, then publishes an introduction to HQ so everyone knows it exists,
-- who is on it, its roadmap and progress -- without exposing tasks, code or
-- private project details. Landing-page case study is a separate state that
-- only the group owner can publish.
create table if not exists public.project_introductions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  project_name text not null check (char_length(project_name) between 2 and 140),
  company_name text not null default 'ADITH HQ',
  summary text not null default '' check (char_length(summary) <= 600),
  problem text not null default '' check (char_length(problem) <= 2000),
  audience text not null default '' check (char_length(audience) <= 600),
  roadmap text not null default '' check (char_length(roadmap) <= 4000),
  progress_percent int not null default 0 check (progress_percent between 0 and 100),
  progress_note text not null default '' check (char_length(progress_note) <= 1000),
  lead_name text not null default '' check (char_length(lead_name) <= 140),
  team text not null default '' check (char_length(team) <= 1000),
  visibility text not null default 'private' check (visibility in ('private','hq')),
  landing_status text not null default 'none' check (landing_status in ('none','pending','published','rejected')),
  published_hq_at timestamptz,
  published_landing_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists project_introductions_hq on public.project_introductions (visibility, updated_at desc);
create index if not exists project_introductions_landing on public.project_introductions (landing_status, updated_at desc);

create or replace function public.can_write_project_intro(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = pid and p.deleted_at is null and (
    (p.scope = 'company' and public.can_write_company(p.company_id))
    or (p.scope = 'general' and public.is_hq())));
$$;
create or replace function public.can_read_project_intro(pid uuid, vis text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (vis = 'hq' and public.i_am_staff())
      or exists (select 1 from public.projects p where p.id = pid and (
        (p.scope = 'company' and exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = p.company_id and m.role in ('company_admin','manager','member')))
        or (p.scope = 'general' and public.i_am_staff())));
$$;
revoke all on function public.can_write_project_intro(uuid), public.can_read_project_intro(uuid, text) from public, anon;
grant execute on function public.can_write_project_intro(uuid), public.can_read_project_intro(uuid, text) to authenticated, service_role;

create or replace function public.project_intro_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Denormalised display names always come from the project itself.
  select p.name, coalesce(c.name, 'ADITH HQ') into new.project_name, new.company_name
    from public.projects p left join public.companies c on c.id = p.company_id where p.id = new.project_id;
  if new.project_name is null then raise exception 'unknown project'; end if;
  if new.landing_status = 'published' and auth.uid() is not null and not public.is_group_owner() then
    raise exception 'Only the group owner can publish a landing case study.' using errcode = '42501';
  end if;
  if new.visibility = 'hq' and (tg_op = 'INSERT' or old.visibility <> 'hq') then new.published_hq_at = now(); end if;
  if new.visibility = 'private' then new.published_hq_at = null; end if;
  if new.landing_status = 'published' and (tg_op = 'INSERT' or old.landing_status <> 'published') then new.published_landing_at = now(); end if;
  if new.landing_status <> 'published' then new.published_landing_at = null; end if;
  new.updated_at = now();
  if auth.uid() is not null then new.updated_by = auth.uid(); end if;
  return new;
end $$;
drop trigger if exists project_intro_guard on public.project_introductions;
create trigger project_intro_guard before insert or update on public.project_introductions
  for each row execute function public.project_intro_guard();

alter table public.project_introductions enable row level security;
drop policy if exists intro_read on public.project_introductions;
create policy intro_read on public.project_introductions for select to authenticated
  using (public.can_read_project_intro(project_id, visibility));
drop policy if exists intro_insert on public.project_introductions;
create policy intro_insert on public.project_introductions for insert to authenticated
  with check (public.can_write_project_intro(project_id));
drop policy if exists intro_update on public.project_introductions;
create policy intro_update on public.project_introductions for update to authenticated
  using (public.can_write_project_intro(project_id) or public.is_group_owner())
  with check (public.can_write_project_intro(project_id) or public.is_group_owner());
drop policy if exists intro_delete on public.project_introductions;
create policy intro_delete on public.project_introductions for delete to authenticated
  using (public.can_write_project_intro(project_id));
-- Public landing page: only owner-published case studies, introduction fields only.
drop policy if exists intro_public on public.project_introductions;
create policy intro_public on public.project_introductions for select to anon
  using (landing_status = 'published');
