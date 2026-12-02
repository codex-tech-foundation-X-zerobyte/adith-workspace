-- Meetings with agenda, notes and action items. Private to each company's staff; HQ can see everything.
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  agenda text check (char_length(agenda) <= 4000),
  notes text check (char_length(notes) <= 20000),
  starts_at timestamptz not null,
  duration_min int not null default 30 check (duration_min between 5 and 720),
  location text check (char_length(location) <= 300),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.meetings (company_id, starts_at desc);

create table public.meeting_actions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  assignee_id uuid references auth.users(id) on delete set null,
  due_date date,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.meeting_actions (meeting_id);

-- an action item always belongs to the company of its meeting; callers cannot choose otherwise
create function public.meeting_actions_set_company() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id into new.company_id from public.meetings where id = new.meeting_id;
  if new.company_id is null then raise exception 'unknown meeting'; end if;
  return new;
end $$;
create trigger meeting_actions_company before insert or update of meeting_id on public.meeting_actions
  for each row execute function public.meeting_actions_set_company();

create function public.audit_meeting() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.log_event('meeting.deleted','meeting',old.id::text,old.company_id,jsonb_build_object('title',old.title));
    return old;
  end if;
  perform public.log_event('meeting.scheduled','meeting',new.id::text,new.company_id,jsonb_build_object('title',new.title));
  return new;
end $$;
create trigger meetings_audit after insert or delete on public.meetings for each row execute function public.audit_meeting();

alter table public.meetings enable row level security;
alter table public.meeting_actions enable row level security;
create policy meetings_read on public.meetings for select to authenticated using (public.is_staff(company_id));
create policy meetings_add on public.meetings for insert to authenticated
  with check (public.is_staff(company_id) and created_by = auth.uid());
create policy meetings_edit on public.meetings for update to authenticated
  using (public.is_staff(company_id)) with check (public.is_staff(company_id));
create policy meetings_remove on public.meetings for delete to authenticated
  using (created_by = auth.uid() or public.can_approve(company_id));
create policy actions_all on public.meeting_actions for all to authenticated
  using (public.is_staff(company_id)) with check (public.is_staff(company_id));
