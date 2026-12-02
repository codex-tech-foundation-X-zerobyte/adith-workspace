-- Client portal: clients see only what staff choose to share with them, and can send requests to the company.

create function public.is_client(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = cid and m.role = 'client');
$$;

-- staff-only company data stays staff-only: clients no longer read department names
drop policy departments_read on public.departments;
create policy departments_read on public.departments for select to authenticated using (public.is_staff(company_id));

-- what staff share
alter table public.projects add column client_visible boolean not null default false;
alter table public.documents add column client_visible boolean not null default false;

create policy documents_client_read on public.documents for select to authenticated
  using (client_visible and public.is_client(company_id));
create policy documents_files_client_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and exists (select 1 from public.documents d
    where d.storage_path = name and d.client_visible and public.is_client(d.company_id)));

-- staff switch sharing on or off for a document (the row itself cannot otherwise be edited)
create function public.set_document_client_visible(p_id uuid, p_visible boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents%rowtype;
begin
  select * into d from public.documents where id = p_id;
  if not found or not public.is_staff(d.company_id) then raise exception 'not allowed'; end if;
  update public.documents set client_visible = p_visible where id = p_id;
  perform public.log_event(case when p_visible then 'document.shared_with_clients' else 'document.unshared' end,'document',p_id::text,d.company_id,jsonb_build_object('title',d.title));
end $$;
revoke all on function public.set_document_client_visible from public, anon;
grant execute on function public.set_document_client_visible to authenticated;

-- clients see shared projects with a progress count, never the tasks themselves
create function public.client_portal_projects(cid uuid)
returns table (id uuid, name text, description text, status public.project_status, tasks_done int, tasks_total int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.description, p.status,
    (select count(*)::int from public.tasks t where t.project_id = p.id and t.status = 'done'),
    (select count(*)::int from public.tasks t where t.project_id = p.id)
  from public.projects p
  where p.company_id = cid and p.client_visible and (public.is_client(cid) or public.is_staff(cid))
  order by p.created_at desc;
$$;
revoke all on function public.client_portal_projects from public, anon;
grant execute on function public.client_portal_projects to authenticated;

-- requests and replies
create type public.request_status as enum ('open','in_progress','closed');
create table public.client_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  body text check (char_length(body) <= 4000),
  status public.request_status not null default 'open',
  created_at timestamptz not null default now()
);
create index on public.client_requests (company_id, status, created_at desc);
create table public.client_request_replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.client_requests(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  from_staff boolean not null default false,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.client_request_replies (request_id, created_at);

-- a reply takes its company from the request, and "from staff" is decided by the database, not by the caller
create function public.reply_set_fields() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.client_requests%rowtype;
begin
  select * into r from public.client_requests where id = new.request_id;
  if not found then raise exception 'unknown request'; end if;
  new.company_id := r.company_id;
  new.from_staff := public.is_staff(r.company_id);
  return new;
end $$;
create trigger replies_fields before insert on public.client_request_replies for each row execute function public.reply_set_fields();

create function public.audit_request() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_event('client_request.created','client_request',new.id::text,new.company_id,jsonb_build_object('title',new.title));
  return new;
end $$;
create trigger client_requests_audit after insert on public.client_requests for each row execute function public.audit_request();

alter table public.client_requests enable row level security;
alter table public.client_request_replies enable row level security;
create policy requests_read on public.client_requests for select to authenticated
  using (public.is_staff(company_id) or requested_by = auth.uid());
create policy requests_send on public.client_requests for insert to authenticated
  with check (requested_by = auth.uid() and public.is_client(company_id) and status = 'open');
create policy replies_read on public.client_request_replies for select to authenticated
  using (public.is_staff(company_id) or exists (select 1 from public.client_requests r where r.id = request_id and r.requested_by = auth.uid()));
create policy replies_send on public.client_request_replies for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.client_requests r
    where r.id = request_id and r.status <> 'closed' and (public.is_staff(r.company_id) or r.requested_by = auth.uid())));

create function public.set_request_status(p_id uuid, p_status public.request_status) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.client_requests%rowtype;
begin
  select * into r from public.client_requests where id = p_id;
  if not found or not public.is_staff(r.company_id) then raise exception 'not allowed'; end if;
  update public.client_requests set status = p_status where id = p_id;
  perform public.log_event('client_request.'||p_status::text,'client_request',p_id::text,r.company_id,jsonb_build_object('title',r.title));
end $$;
revoke all on function public.set_request_status from public, anon;
grant execute on function public.set_request_status to authenticated;
