-- ADITH foundation: company tree, roles, access rules (RLS), audit log
create type public.app_role as enum ('group_owner','group_admin','company_admin','manager','member','client','vendor');

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null, tagline text, created_at timestamptz not null default now()
);
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  slug text not null unique, name text not null,
  accent text not null default '#6D9BFF',
  created_at timestamptz not null default now()
);
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null, created_at timestamptz not null default now(),
  unique (company_id, name)
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, avatar_url text, created_at timestamptz not null default now()
);
-- company_id null = group (HQ) level membership
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  constraint hq_roles_have_no_company check (
    (company_id is null) = (role in ('group_owner','group_admin'))
  ),
  unique nulls not distinct (user_id, company_id, department_id)
);
create index on public.memberships (user_id);
create index on public.memberships (company_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  action text not null, target_type text, target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (company_id, created_at desc);

-- ---------- access helpers (used by every policy) ----------
create function public.is_hq() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.user_id = auth.uid() and m.company_id is null and m.role in ('group_owner','group_admin'));
$$;
create function public.has_company_access(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = cid);
$$;
create function public.is_company_admin(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.memberships m
    where m.user_id = auth.uid() and m.company_id = cid and m.role = 'company_admin');
$$;

-- ---------- audit ----------
create function public.log_event(p_action text, p_target_type text, p_target_id text, p_company uuid, p_meta jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (auth.uid(), p_company, p_action, p_target_type, p_target_id, coalesce(p_meta, '{}'));
$$;
revoke all on function public.log_event from public, anon;
grant execute on function public.log_event to authenticated, service_role;

create function public.audit_membership() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.log_event('membership.revoked','membership',old.id::text,old.company_id,jsonb_build_object('user',old.user_id,'role',old.role));
    return old;
  end if;
  perform public.log_event(case tg_op when 'INSERT' then 'membership.granted' else 'membership.changed' end,
    'membership',new.id::text,new.company_id,jsonb_build_object('user',new.user_id,'role',new.role));
  return new;
end $$;
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function public.audit_membership();

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- row level security ----------
alter table public.groups enable row level security;
alter table public.companies enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.audit_log enable row level security;

create policy groups_read on public.groups for select to authenticated using (public.is_hq());
create policy companies_read on public.companies for select to authenticated using (public.has_company_access(id));
create policy companies_write on public.companies for all to authenticated using (public.is_hq()) with check (public.is_hq());
create policy departments_read on public.departments for select to authenticated using (public.has_company_access(company_id));
create policy departments_write on public.departments for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid() or public.is_hq());
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy memberships_read on public.memberships for select to authenticated
  using (user_id = auth.uid() or (company_id is null and public.is_hq()) or (company_id is not null and public.is_company_admin(company_id)));
-- company admins manage only their own company; group-level grants need HQ
create policy memberships_write on public.memberships for all to authenticated
  using ((company_id is null and public.is_hq()) or (company_id is not null and public.is_company_admin(company_id)))
  with check ((company_id is null and public.is_hq()) or (company_id is not null and public.is_company_admin(company_id)));
create policy audit_read on public.audit_log for select to authenticated
  using (public.is_hq() or (company_id is not null and public.is_company_admin(company_id)));
-- audit rows are append-only and written only through log_event
revoke insert, update, delete on public.audit_log from anon, authenticated;
