-- Ping Mirabel (Samuel, 29 Dec 2026): a button in the meeting room, floating
-- bar and meeting page asks Mirabel to summarise. The ping is a queue row;
-- Mirabel acknowledges it through MCP (status received -> summarizing), and
-- that confirmation is shown live in the meeting room ("Mirabel received
-- your ping" / "Mirabel is summarizing this meeting") with a silent message
-- in the meeting chat. She never joins the call and never speaks.
-- Chat saving is host-only, default OFF, with a visible banner when ON;
-- saved chat (sender + time) joins the minutes/decisions/actions in
-- get_meeting so the summary can say who said what. Spoken words are not
-- transcribed (phase 2); the summary covers the typed record + saved chat.

alter table public.meetings add column if not exists chat_saving boolean not null default false;

create table if not exists public.meeting_pings (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  requested_name text not null,
  mode text not null default 'now' check (mode in ('now','end')),
  status text not null default 'pending' check (status in ('pending','received','summarizing','done')),
  summary text check (char_length(summary) <= 20000),
  created_at timestamptz not null default now(),
  received_at timestamptz,
  summarizing_at timestamptz,
  completed_at timestamptz
);
create index if not exists meeting_pings_meeting on public.meeting_pings (meeting_id, created_at desc);
create index if not exists meeting_pings_pending on public.meeting_pings (status, created_at) where status <> 'done';

create table if not exists public.meeting_chat (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_name text not null,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists meeting_chat_meeting on public.meeting_chat (meeting_id, created_at);

-- Who may touch a meeting's pings/chat: same people who may read/document
-- the meeting itself. Company staff, or any ADITH staff for general.
create or replace function public.meeting_visible(p_meeting uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meetings m where m.id = p_meeting
    and (public.is_staff(m.company_id) or (m.scope = 'general' and public.i_am_staff())));
$$;
revoke all on function public.meeting_visible(uuid) from public, anon;
grant execute on function public.meeting_visible(uuid) to authenticated;

alter table public.meeting_pings enable row level security;
alter table public.meeting_chat enable row level security;
drop policy if exists pings_read on public.meeting_pings;
create policy pings_read on public.meeting_pings for select to authenticated
  using (public.meeting_visible(meeting_id));
drop policy if exists pings_add on public.meeting_pings;
create policy pings_add on public.meeting_pings for insert to authenticated
  with check (requested_by = auth.uid() and public.meeting_visible(meeting_id));
drop policy if exists chat_read on public.meeting_chat;
create policy chat_read on public.meeting_chat for select to authenticated
  using (public.meeting_visible(meeting_id));
drop policy if exists chat_add on public.meeting_chat;
create policy chat_add on public.meeting_chat for insert to authenticated
  with check (sender_id = auth.uid() and public.meeting_visible(meeting_id)
    and exists (select 1 from public.meetings m where m.id = meeting_id and m.chat_saving));
drop policy if exists chat_remove on public.meeting_chat;
create policy chat_remove on public.meeting_chat for delete to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id
    and (m.created_by = auth.uid() or public.can_approve(m.company_id))));

-- ---------- MCP: the ping queue Mirabel works from ----------
-- Scope rule matches mcp_meeting: token companies, plus general group
-- meetings for HQ owners. Acknowledging flips the visible confirmation in
-- the room; completing writes the summary back into the minutes.
create or replace function public.mcp_meeting_pings(p_hash text, p_status text default 'pending')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  return coalesce((select jsonb_agg(x order by x->>'created_at') from (
    select jsonb_build_object('id', p.id, 'meeting_id', p.meeting_id, 'meeting_title', m.title,
      'scope', m.scope, 'company', coalesce(c.slug, 'adith-general'),
      'requested_by', p.requested_name, 'mode', p.mode, 'status', p.status,
      'created_at', p.created_at, 'starts_at', m.starts_at, 'ended_at', m.ended_at) as x
    from public.meeting_pings p
    join public.meetings m on m.id = p.meeting_id
    left join public.companies c on c.id = m.company_id
    where (m.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
           or (m.scope = 'general' and public.mcp_is_hq(a.o_uid)))
      and (p_status = 'all' or p.status = p_status
           or (p_status = 'pending' and p.status in ('pending','received','summarizing')))
    order by p.created_at limit 30) q), '[]'::jsonb);
end $$;

create or replace function public.mcp_ack_meeting_ping(p_hash text, p_id uuid, p_stage text default 'summarizing')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; p public.meeting_pings%rowtype; m public.meetings%rowtype;
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if p_stage not in ('received','summarizing') then raise exception 'stage must be received or summarizing'; end if;
  select * into p from public.meeting_pings where id = p_id;
  if not found then raise exception 'meeting ping not found'; end if;
  select * into m from public.meetings where id = p.meeting_id
    and (company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
         or (scope = 'general' and public.mcp_is_hq(a.o_uid)));
  if not found then raise exception 'meeting ping not found'; end if;
  if p.status = 'done' then
    return jsonb_build_object('verified', true, 'id', p.id, 'status', 'done',
      'message', 'This ping was already completed.');
  end if;
  update public.meeting_pings set
    status = p_stage,
    received_at = coalesce(received_at, now()),
    summarizing_at = case when p_stage = 'summarizing' then coalesce(summarizing_at, now()) else summarizing_at end
  where id = p.id returning * into p;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, m.company_id, 'meeting.ping_acknowledged_by_ai', 'meeting', m.id::text,
          jsonb_build_object('ping', p.id, 'stage', p_stage, 'via', 'mcp', 'token', a.o_token));
  return jsonb_build_object('verified', p.status = p_stage, 'id', p.id, 'status', p.status,
    'meeting_id', m.id, 'meeting_title', m.title,
    'message', case when p_stage = 'summarizing'
      then 'The meeting room now shows: Mirabel is summarizing this meeting.'
      else 'The meeting room now shows: Mirabel received your ping.' end);
end $$;

create or replace function public.mcp_complete_meeting_ping(p_hash text, p_id uuid, p_summary text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; p public.meeting_pings%rowtype; m public.meetings%rowtype; s text := btrim(coalesce(p_summary, ''));
begin
  select * into a from public.mcp_auth(p_hash);
  if a.o_scope <> 'read_write' then raise exception 'this token is read-only'; end if;
  if char_length(s) not between 20 and 16000 then raise exception 'summary must be 20 to 16000 characters'; end if;
  select * into p from public.meeting_pings where id = p_id;
  if not found then raise exception 'meeting ping not found'; end if;
  select * into m from public.meetings where id = p.meeting_id
    and (company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
         or (scope = 'general' and public.mcp_is_hq(a.o_uid)));
  if not found then raise exception 'meeting ping not found'; end if;
  if p.status = 'done' then
    return jsonb_build_object('verified', true, 'id', p.id, 'status', 'done',
      'message', 'This ping was already completed; the minutes were not changed again.');
  end if;
  update public.meetings set notes = left(
    coalesce(notes || E'\n\n', '') ||
    '[' || to_char(now() at time zone 'Africa/Lagos', 'HH24:MI') || ' Mirabel] Meeting summary' ||
    E'\n' || s, 20000)
  where id = m.id;
  update public.meeting_pings set status = 'done', summary = s,
    received_at = coalesce(received_at, now()), completed_at = now()
  where id = p.id returning * into p;
  insert into public.audit_log (actor_id, company_id, action, target_type, target_id, metadata)
  values (a.o_uid, m.company_id, 'meeting.summary_by_ai', 'meeting', m.id::text,
          jsonb_build_object('ping', p.id, 'via', 'mcp', 'token', a.o_token));
  return jsonb_build_object('verified', p.status = 'done', 'id', p.id, 'status', p.status,
    'meeting_id', m.id, 'meeting_title', m.title,
    'message', 'Summary saved into the meeting minutes. The meeting room now shows it is done.');
end $$;

revoke all on function public.mcp_meeting_pings(text, text),
  public.mcp_ack_meeting_ping(text, uuid, text),
  public.mcp_complete_meeting_ping(text, uuid, text) from public;
grant execute on function public.mcp_meeting_pings(text, text),
  public.mcp_ack_meeting_ping(text, uuid, text),
  public.mcp_complete_meeting_ping(text, uuid, text) to anon, authenticated, service_role;

-- get_meeting now carries saved chat + pings, and says plainly what is captured.
create or replace function public.mcp_meeting(p_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; m public.meetings%rowtype; r jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select * into m from public.meetings where id = p_id
    and (company_id in (select public.mcp_companies(a.o_uid, a.o_restrict))
         or (scope = 'general' and public.mcp_is_hq(a.o_uid)));
  if not found then raise exception 'meeting not found'; end if;
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'scope', m.scope,
    'company', coalesce((select c.slug from public.companies c where c.id = m.company_id), 'adith-general'),
    'company_name', coalesce((select c.name from public.companies c where c.id = m.company_id), 'ADITH general group'),
    'starts_at', m.starts_at, 'minutes', m.duration_min, 'location', m.location,
    'ended_at', m.ended_at, 'created_by', public.mcp_name(m.created_by),
    'agenda', m.agenda, 'minutes_notes', m.notes,
    'action_items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title,
        'assignee', public.mcp_name(x.assignee_id), 'due_date', x.due_date, 'done', x.done) order by x.created_at)
      from public.meeting_actions x where x.meeting_id = m.id), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'body', left(d.body, 4000),
        'by', public.mcp_name(d.created_by), 'created_at', d.created_at) order by d.created_at)
      from public.office_decisions d
      where m.company_id is not null and d.company_id = m.company_id
        and d.body like '%Decided in the meeting: ' || m.title), '[]'::jsonb),
    'attendees', coalesce((select jsonb_agg(jsonb_build_object('name', x.display_name, 'status', x.status,
        'decided_at', x.decided_at) order by x.created_at)
      from public.meeting_admissions x where x.meeting_id = m.id), '[]'::jsonb),
    'guests', coalesce((select jsonb_agg(jsonb_build_object('name', g.display_name, 'joined_at', g.joined_at) order by g.joined_at)
      from public.meeting_guests g where g.meeting_id = m.id), '[]'::jsonb),
    'chat_saving', m.chat_saving,
    'saved_chat', coalesce((select jsonb_agg(jsonb_build_object('from', ch.sender_name, 'text', ch.body,
        'at', ch.created_at) order by ch.created_at)
      from (select * from public.meeting_chat where meeting_id = m.id order by created_at limit 500) ch), '[]'::jsonb),
    'pings', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'requested_by', p.requested_name,
        'mode', p.mode, 'status', p.status, 'created_at', p.created_at,
        'completed_at', p.completed_at) order by p.created_at)
      from public.meeting_pings p where p.meeting_id = m.id), '[]'::jsonb),
    'chat_note', case when m.chat_saving
      then 'Chat saving is ON for this meeting: saved_chat above is who typed what, with times. Spoken words are not transcribed; summarise from minutes, decisions, actions and saved chat, and say so.'
      else 'Chat saving is OFF: live chat is not stored. The minutes above are the written record. Spoken words are not transcribed.' end
  ) into r;
  return r;
end $$;
grant execute on function public.mcp_meeting(text, uuid) to anon, authenticated, service_role;

update public.ai_settings set value = value || '{
  "list_meeting_pings":     {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "ack_meeting_ping":       {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "complete_meeting_ping":  {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]}
}'::jsonb where key = 'tools';
