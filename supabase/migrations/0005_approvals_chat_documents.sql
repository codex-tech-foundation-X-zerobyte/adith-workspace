-- Approvals, chat and documents. All private to each company's staff; HQ can see everything.

-- who may approve things: HQ, company admins and managers
create function public.can_approve(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.memberships m
    where m.user_id = auth.uid() and m.company_id = cid and m.role in ('company_admin','manager'));
$$;

-- ---------- approvals ----------
create type public.approval_status as enum ('pending','approved','rejected','cancelled');

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  details text check (char_length(details) <= 4000),
  status public.approval_status not null default 'pending',
  requested_by uuid not null references auth.users(id) on delete cascade,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (char_length(decision_note) <= 1000),
  created_at timestamptz not null default now()
);
create index on public.approvals (company_id, status, created_at desc);

alter table public.approvals enable row level security;
create policy approvals_read on public.approvals for select to authenticated using (public.is_staff(company_id));
-- people can only file requests in their own name; deciding goes through decide_approval() below
create policy approvals_insert on public.approvals for insert to authenticated
  with check (public.is_staff(company_id) and requested_by = auth.uid() and status = 'pending' and decided_by is null);

create function public.audit_approval_created() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_event('approval.requested','approval',new.id::text,new.company_id,jsonb_build_object('title',new.title));
  return new;
end $$;
create trigger approvals_audit after insert on public.approvals for each row execute function public.audit_approval_created();

-- approve or reject; nobody can decide their own request
create function public.decide_approval(p_id uuid, p_status public.approval_status, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.approvals%rowtype;
begin
  if p_status not in ('approved','rejected') then raise exception 'invalid decision'; end if;
  select * into a from public.approvals where id = p_id for update;
  if not found or not public.can_approve(a.company_id) then raise exception 'not allowed'; end if;
  if a.status <> 'pending' then raise exception 'already decided'; end if;
  if a.requested_by = auth.uid() then raise exception 'you cannot decide your own request'; end if;
  update public.approvals set status = p_status, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(left(coalesce(p_note,''),1000),'') where id = p_id;
  perform public.log_event('approval.'||p_status::text,'approval',p_id::text,a.company_id,jsonb_build_object('title',a.title));
end $$;
revoke all on function public.decide_approval from public, anon;
grant execute on function public.decide_approval to authenticated;

-- the requester may withdraw a request that is still pending
create function public.cancel_approval(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.approvals%rowtype;
begin
  select * into a from public.approvals where id = p_id for update;
  if not found or a.requested_by <> auth.uid() or a.status <> 'pending' then raise exception 'not allowed'; end if;
  update public.approvals set status = 'cancelled', decided_at = now() where id = p_id;
  perform public.log_event('approval.cancelled','approval',p_id::text,a.company_id,jsonb_build_object('title',a.title));
end $$;
revoke all on function public.cancel_approval from public, anon;
grant execute on function public.cancel_approval to authenticated;

-- ---------- chat ----------
create table public.channels (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{1,38}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.messages (channel_id, created_at desc);

-- a message always belongs to the company of its channel
create function public.messages_set_company() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id into new.company_id from public.channels where id = new.channel_id;
  if new.company_id is null then raise exception 'unknown channel'; end if;
  return new;
end $$;
create trigger messages_company before insert on public.messages for each row execute function public.messages_set_company();

alter table public.channels enable row level security;
alter table public.messages enable row level security;
create policy channels_read on public.channels for select to authenticated using (public.is_staff(company_id));
create policy channels_create on public.channels for insert to authenticated
  with check (public.can_approve(company_id) and created_by = auth.uid());
create policy messages_read on public.messages for select to authenticated using (public.is_staff(company_id));
create policy messages_post on public.messages for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.channels c where c.id = channel_id and public.is_staff(c.company_id)));

-- every company starts with a general channel
create function public.company_default_channel() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.channels (company_id, name) values (new.id, 'general') on conflict do nothing;
  return new;
end $$;
create trigger companies_default_channel after insert on public.companies for each row execute function public.company_default_channel();
insert into public.channels (company_id, name) select id, 'general' from public.companies on conflict do nothing;

-- ---------- documents ----------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 160),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.documents (company_id, created_at desc);
alter table public.documents enable row level security;
create policy documents_read on public.documents for select to authenticated using (public.is_staff(company_id));
create policy documents_add on public.documents for insert to authenticated
  with check (public.is_staff(company_id) and uploaded_by = auth.uid() and storage_path like company_id::text || '/%');
create policy documents_remove on public.documents for delete to authenticated
  using (uploaded_by = auth.uid() or public.can_approve(company_id));

create function public.audit_document() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.log_event('document.deleted','document',old.id::text,old.company_id,jsonb_build_object('title',old.title));
    return old;
  end if;
  perform public.log_event('document.uploaded','document',new.id::text,new.company_id,jsonb_build_object('title',new.title));
  return new;
end $$;
create trigger documents_audit after insert or delete on public.documents for each row execute function public.audit_document();

-- private storage bucket, 25 MB per file; files live under <company id>/<file>
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents','documents',false,26214400) on conflict (id) do nothing;

create policy documents_files_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_staff(((storage.foldername(name))[1])::uuid));
create policy documents_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_staff(((storage.foldername(name))[1])::uuid));
create policy documents_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (owner_id = auth.uid()::text or public.can_approve(((storage.foldername(name))[1])::uuid)));

-- names of colleagues, so chat and approvals can show who wrote what (only for people who are staff of that company)
create function public.company_staff_names(cid uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select distinct p.id, coalesce(nullif(p.full_name,''), p.email, 'Colleague')
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = cid and public.is_staff(cid);
$$;
revoke all on function public.company_staff_names from public, anon;
grant execute on function public.company_staff_names to authenticated;
