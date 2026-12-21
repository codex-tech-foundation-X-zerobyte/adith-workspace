-- Batch F (Samuel post-meeting list item 15): presentation room + client
-- portal Codex parity. Study: ~/workspace/codex-department-study/
-- CODEX-PRESENTATION-CLIENT-PORTAL.md. Codex model: client gets a Client ID
-- (CTF-CLI-XXXXXXXX) + password, logs in with ID or email, portal shows own
-- projects/milestones/updates/files/requests/maintenance; presentation board
-- is internal-only (presenter drives 5 stages, audience watches live).
-- ADITH adaptation: Client ID PREFIX-CLI-XXXXXX (company prefix like worker
-- IDs), set-password link instead of a temp password, and — Samuel's explicit
-- ask — a company presentation can invite named clients of that company, who
-- join view-only from their portal. Group sessions stay staff-only.
-- Additive only.

-- ---------- client IDs ----------
create table if not exists public.client_ids (
  user_id uuid primary key references auth.users(id) on delete cascade,
  client_id text not null unique,
  company_id uuid references public.companies(id) on delete set null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table public.client_ids enable row level security;
drop policy if exists client_ids_read on public.client_ids;
create policy client_ids_read on public.client_ids for select to authenticated
  using (user_id = auth.uid() or public.is_hq()
         or (company_id is not null and public.is_staff(company_id)));
-- No write policies: issued/disabled only by the functions below.

create or replace function public.ensure_client_id(p_user uuid, p_company uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  existing text; cid uuid; candidate text; alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea; i int;
begin
  if auth.uid() is not null and auth.uid() <> p_user and not public.is_hq()
     and not (p_company is not null and public.is_real_company_admin(p_company)) then
    raise exception 'You cannot issue a client ID for this person.' using errcode = '42501';
  end if;
  select client_id into existing from public.client_ids where user_id = p_user;
  if existing is not null then return existing; end if;
  cid := coalesce(p_company,
    (select m.company_id from public.memberships m
      where m.user_id = p_user and m.role = 'client' order by m.created_at limit 1));
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    candidate := public.worker_id_prefix(cid) || '-CLI-';
    for i in 0..5 loop
      candidate := candidate || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    begin
      insert into public.client_ids (user_id, client_id, company_id, created_by)
      values (p_user, candidate, cid, auth.uid());
      return candidate;
    exception when unique_violation then
      select client_id into existing from public.client_ids where user_id = p_user;
      if existing is not null then return existing; end if;
    end;
  end loop;
end $$;
revoke all on function public.ensure_client_id(uuid, uuid) from public, anon;
grant execute on function public.ensure_client_id(uuid, uuid) to authenticated, service_role;

-- Disable / re-enable a client's access. Real admin of the client's company
-- (or group owner) only; a read-only co-founder cannot. Disabled = client ID
-- login refused and portal scope closed (is_client below), membership kept so
-- re-enabling restores everything.
create or replace function public.set_client_access(p_user uuid, p_company uuid, p_enabled boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  if auth.uid() is null or not (public.is_group_owner() or public.is_real_company_admin(p_company)) then
    raise exception 'Only this company''s own admin can change client access.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.memberships m
                 where m.user_id = p_user and m.company_id = p_company and m.role = 'client') then
    raise exception 'That person is not a client of this company.' using errcode = '22023';
  end if;
  v_id := public.ensure_client_id(p_user, p_company);
  update public.client_ids set status = case when p_enabled then 'active' else 'disabled' end
   where user_id = p_user;
  perform public.log_event(case when p_enabled then 'client.enabled' else 'client.disabled' end,
    'user', p_user::text, p_company, jsonb_build_object('client_id', v_id));
  return v_id;
end $$;
revoke all on function public.set_client_access(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_client_access(uuid, uuid, boolean) to authenticated;

-- A disabled client is not a client anywhere the portal scope is checked
-- (shared documents, requests, portal projects, presentation invites).
create or replace function public.is_client(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.user_id = auth.uid() and m.company_id = cid and m.role = 'client')
     and not exists (select 1 from public.client_ids c
                     where c.user_id = auth.uid() and c.company_id = cid and c.status = 'disabled');
$$;

-- Sign-in lookup: service role only, active clients with a live client
-- membership in the ID's company. Generic failures in the app.
create or replace function public.client_login_email(p_client_id text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email from public.client_ids c join auth.users u on u.id = c.user_id
  where c.client_id = upper(btrim(p_client_id)) and c.status = 'active'
    and exists (select 1 from public.memberships m
                where m.user_id = c.user_id and m.company_id = c.company_id and m.role = 'client');
$$;
revoke all on function public.client_login_email(text) from public, anon, authenticated;
grant execute on function public.client_login_email(text) to service_role;

-- A pure client signs in with their client ID (or email), not a worker ID:
-- worker-ID login stops resolving for accounts with no staff/HQ membership.
create or replace function public.worker_login_email(p_worker_id text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email from public.worker_ids w join auth.users u on u.id = w.user_id
  where w.worker_id = upper(btrim(p_worker_id))
    and exists (select 1 from public.memberships m
                where m.user_id = w.user_id and m.role in
                  ('group_owner','group_admin','company_admin','manager','member','vendor'));
$$;
revoke all on function public.worker_login_email(text) from public, anon, authenticated;
grant execute on function public.worker_login_email(text) to service_role;

-- Backfill: every existing client membership gets a client ID now.
do $$
declare r record;
begin
  for r in select distinct on (m.user_id) m.user_id, m.company_id
             from public.memberships m where m.role = 'client'
            order by m.user_id, m.created_at loop
    perform public.ensure_client_id(r.user_id, r.company_id);
  end loop;
end $$;

-- ---------- presentation: invited clients ----------
create table if not exists public.presentation_client_invites (
  session_id uuid not null references public.presentation_sessions(id) on delete cascade,
  client_user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (session_id, client_user_id)
);
alter table public.presentation_client_invites enable row level security;
drop policy if exists pci_read on public.presentation_client_invites;
create policy pci_read on public.presentation_client_invites for select to authenticated
  using (client_user_id = auth.uid()
         or exists (select 1 from public.presentation_sessions s
                    where s.id = session_id
                      and (s.presenter_id = auth.uid() or public.is_hq()
                           or (s.company_id is not null and public.is_staff(s.company_id)))));
drop policy if exists pci_write on public.presentation_client_invites;
create policy pci_write on public.presentation_client_invites for insert to authenticated
  with check (exists (select 1 from public.presentation_sessions s
                      where s.id = session_id and s.company_id is not null
                        and (s.presenter_id = auth.uid() or public.is_real_company_admin(s.company_id))
                        and exists (select 1 from public.memberships m
                                    where m.user_id = client_user_id
                                      and m.company_id = s.company_id and m.role = 'client')));
drop policy if exists pci_remove on public.presentation_client_invites;
create policy pci_remove on public.presentation_client_invites for delete to authenticated
  using (exists (select 1 from public.presentation_sessions s
                 where s.id = session_id
                   and (s.presenter_id = auth.uid()
                        or (s.company_id is not null and public.is_real_company_admin(s.company_id)))));
revoke all on public.presentation_client_invites from anon;
-- Batch B: a read-only co-founder cannot invite clients in another company.
drop trigger if exists guard_founder_readonly on public.presentation_client_invites;
create trigger guard_founder_readonly before insert or update or delete
  on public.presentation_client_invites
  for each row execute function public.guard_founder_readonly('parent:presentation_sessions:session_id');

-- Invited clients may watch that one company session (never group sessions,
-- never other companies'). Everyone else keeps the 0022 audience. The invite
-- check is a security-definer helper: a direct subquery would recurse
-- (invites policy reads sessions, sessions policy would read invites).
create or replace function public.is_invited_presentation_client(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.presentation_client_invites i
                 where i.session_id = p_session and i.client_user_id = auth.uid());
$$;
revoke all on function public.is_invited_presentation_client(uuid) from public, anon;
grant execute on function public.is_invited_presentation_client(uuid) to authenticated;
drop policy if exists ps_read on public.presentation_sessions;
create policy ps_read on public.presentation_sessions for select to authenticated
  using (presenter_id = auth.uid() or public.is_hq()
         or (company_id is null and public.is_any_staff())
         or (company_id is not null and public.is_staff(company_id))
         or (company_id is not null and public.is_client(company_id)
             and public.is_invited_presentation_client(presentation_sessions.id)));
-- HQ may end a session (Codex: Main Admin ends any); the guard trigger below
-- plus Batch B's read-only guard keep a read-only co-founder from changing
-- another company's session at all.
drop policy if exists ps_drive on public.presentation_sessions;
create policy ps_drive on public.presentation_sessions for update to authenticated
  using (presenter_id = auth.uid() or public.is_hq())
  with check (presenter_id = auth.uid() or public.is_hq());

-- Codex guard: identity immutable, ended never restarts, only the presenter
-- controls the stage, state_version is server-owned, one live session per
-- presenter (starting a new one ends the previous).
create or replace function public.guard_presentation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.presentation_sessions
       set status = 'ended', ended_at = now(), updated_at = now()
     where presenter_id = new.presenter_id and status = 'live';
    new.status := 'live'; new.ended_at := null; new.state_version := 0;
    new.started_at := now(); new.updated_at := now();
    return new;
  end if;
  if (new.id, new.presenter_id, new.company_id, new.deck_id)
     is distinct from (old.id, old.presenter_id, old.company_id, old.deck_id) then
    raise exception 'A presentation''s presenter, company and deck cannot change.' using errcode = '23514';
  end if;
  if old.status = 'ended' and new.status = 'live' then
    raise exception 'An ended presentation cannot be restarted. Start a new one.' using errcode = '23514';
  end if;
  if auth.uid() is not null and auth.uid() <> old.presenter_id
     and (new.state, new.title) is distinct from (old.state, old.title) then
    raise exception 'Only the presenter controls the stage.' using errcode = '42501';
  end if;
  if new.state is distinct from old.state then
    new.state_version := old.state_version + 1;
  else
    new.state_version := old.state_version;
  end if;
  if new.status = 'ended' and old.status = 'live' then new.ended_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.guard_presentation() from public, anon, authenticated;
drop trigger if exists guard_presentation on public.presentation_sessions;
create trigger guard_presentation before insert or update on public.presentation_sessions
  for each row execute function public.guard_presentation();

-- ---------- notifications: invited clients ----------
-- Presentation started/ended now also reaches invited clients, landing in
-- their portal. Staff audience unchanged (0057).
create or replace function public.notify_presentation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text := public.person_name(new.presenter_id);
  slug text;
  r record;
begin
  select c.slug into slug from public.companies c where c.id = new.company_id;
  if tg_op = 'INSERT' and new.status = 'live' then
    if new.company_id is null then
      perform public.notify_all_staff('presentations', who || ' started a presentation', new.title, '/presentations', new.presenter_id);
    else
      perform public.notify_company(new.company_id, 'presentations', who || ' started a presentation', new.title, '/presentations', new.presenter_id);
    end if;
  elsif tg_op = 'UPDATE' and new.status = 'ended' and old.status <> 'ended' then
    if new.company_id is null then
      perform public.notify_all_staff('presentations', 'Presentation ended', new.title, '/presentations', auth.uid());
    else
      perform public.notify_company(new.company_id, 'presentations', 'Presentation ended', new.title, '/presentations', auth.uid());
    end if;
    if slug is not null then
      for r in select i.client_user_id from public.presentation_client_invites i
                where i.session_id = new.id loop
        perform public.notify_user(r.client_user_id, new.company_id, 'presentations',
          'Presentation ended', new.title,
          '/portal/' || slug || '/presentations/' || new.id::text, auth.uid());
      end loop;
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_presentation() from public, anon, authenticated;

create or replace function public.notify_presentation_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record; slug text;
begin
  select ps.title, ps.company_id, ps.presenter_id, ps.status into s
    from public.presentation_sessions ps where ps.id = new.session_id;
  if s.company_id is null or s.status <> 'live' then return new; end if;
  select c.slug into slug from public.companies c where c.id = s.company_id;
  perform public.notify_user(new.client_user_id, s.company_id, 'presentations',
    public.person_name(s.presenter_id) || ' invited you to a presentation', s.title,
    '/portal/' || slug || '/presentations/' || new.session_id::text, new.invited_by);
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_presentation_invite() from public, anon, authenticated;
drop trigger if exists presentation_invite_notify on public.presentation_client_invites;
create trigger presentation_invite_notify after insert on public.presentation_client_invites
  for each row execute function public.notify_presentation_invite();
