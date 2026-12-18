-- AI operations, part 2: how the AI should sound (response style), when a person must step in (escalation rules)
-- and what HQ is told (alerts). Everything is stored with the other AI settings and changed only by HQ.

alter table public.ai_settings drop constraint ai_settings_key_check;
alter table public.ai_settings add constraint ai_settings_key_check check (key in ('autonomy_level','tools','recruitment','confirm_required','style','escalation','alerts'));
insert into public.ai_settings (key, value) values
  ('style', '{"tone":"professional","length":"normal","note":""}'),
  ('escalation', '{"confirm_tools":[],"max_changes_per_hour":60}'),
  ('alerts', '{"refused":true,"limit_hit":true,"errors":false}')
on conflict (key) do nothing;

-- HQ writes go through ai_set_setting: check the shape of the three new settings there.
create or replace function public.ai_set_setting(p_key text, p_value jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare t text; n numeric;
begin
  if not public.is_hq() then raise exception 'Only HQ can change the AI settings.'; end if;
  if p_key = 'autonomy_level' and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not in (1,2,3,4)) then raise exception 'Autonomy level must be 1, 2, 3 or 4.'; end if;
  if p_key = 'style' then
    if jsonb_typeof(p_value) <> 'object' or p_value ->> 'tone' not in ('professional','friendly','direct') or p_value ->> 'length' not in ('brief','normal','detailed')
       or jsonb_typeof(p_value -> 'note') <> 'string' or char_length(p_value ->> 'note') > 300 then raise exception 'Choose a tone and a length; the note is up to 300 characters.'; end if;
  elsif p_key = 'escalation' then
    if jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value -> 'confirm_tools') <> 'array' or jsonb_typeof(p_value -> 'max_changes_per_hour') <> 'number' then raise exception 'Invalid escalation rules.'; end if;
    n := (p_value ->> 'max_changes_per_hour')::numeric;
    if n <> trunc(n) or n < 5 or n > 500 then raise exception 'The hourly limit is a whole number from 5 to 500.'; end if;
    for t in select jsonb_array_elements_text(p_value -> 'confirm_tools') loop
      if t not in ('add_task','set_task_status','submit_application','update_application_status','update_recruitment_config') then raise exception 'Unknown tool.'; end if;
    end loop;
  elsif p_key = 'alerts' then
    if jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value -> 'refused') <> 'boolean' or jsonb_typeof(p_value -> 'limit_hit') <> 'boolean' or jsonb_typeof(p_value -> 'errors') <> 'boolean' then raise exception 'Invalid alert settings.'; end if;
  end if;
  insert into public.ai_settings (key, value, updated_by, updated_at) values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = auth.uid(), updated_at = now();
  perform public.log_event('ai.setting.changed', 'ai_setting', p_key, null, '{}');
end $$;

-- Alerts for HQ. Repeats of the same kind for the same person within 15 minutes are folded into one row (count goes up).
create table public.ai_alerts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('refused','limit_hit','error')),
  actor_id uuid references auth.users(id) on delete set null,
  tool text not null,
  detail text check (detail is null or char_length(detail) <= 200),
  count int not null default 1,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.ai_alerts (read_at, last_at desc);
alter table public.ai_alerts enable row level security;
create policy aal2_read on public.ai_alerts for select to authenticated using (public.is_hq());
revoke all on public.ai_alerts from anon;
revoke insert, update, delete on public.ai_alerts from authenticated;

create function public.ai_raise_alert(p_kind text, p_actor uuid, p_tool text, p_detail text) returns void
language plpgsql security definer set search_path = '' as $$
declare on_ boolean; a bigint;
begin
  select coalesce((value ->> case p_kind when 'refused' then 'refused' when 'limit_hit' then 'limit_hit' else 'errors' end)::boolean, false) into on_ from public.ai_settings where key = 'alerts';
  if on_ is not true then return; end if;
  select id into a from public.ai_alerts where kind = p_kind and actor_id is not distinct from p_actor and read_at is null and last_at > now() - interval '15 minutes' order by last_at desc limit 1;
  if a is not null then update public.ai_alerts set count = count + 1, last_at = now() where id = a;
  else insert into public.ai_alerts (kind, actor_id, tool, detail) values (p_kind, p_actor, left(p_tool, 60), left(p_detail, 200)); end if;
end $$;
revoke all on function public.ai_raise_alert from public, anon, authenticated;

create function public.ai_alerts_mark_read() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_hq() then raise exception 'Only HQ can do this.'; end if;
  update public.ai_alerts set read_at = now() where read_at is null;
end $$;
revoke all on function public.ai_alerts_mark_read from public, anon;
grant execute on function public.ai_alerts_mark_read to authenticated;

-- Every logged AI call can raise an alert: refused calls and (if switched on) errors.
create or replace function public.ai_log(p_uid uuid, p_token uuid, p_tool text, p_result text, p_ttype text default null, p_tid text default null, p_company uuid default null, p_approval text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ai_audit_log (actor_id, token_id, tool, result, target_type, target_id, company_id, approval)
  values (p_uid, p_token, left(p_tool, 60), p_result, p_ttype, p_tid, p_company, p_approval);
  if p_result = 'denied' then perform public.ai_raise_alert('refused', p_uid, p_tool, 'The AI was refused: the tool is off, the role is not allowed, or the autonomy level blocks it.');
  elsif p_result = 'error' then perform public.ai_raise_alert('error', p_uid, p_tool, 'A tool call failed.'); end if;
end $$;

-- What the tool server needs before answering: style, rules and how many changes this person's AI has already made this hour.
create function public.mcp_policy(p_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; esc jsonb; st jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  select value into st from public.ai_settings where key = 'style';
  select value into esc from public.ai_settings where key = 'escalation';
  return jsonb_build_object('style', coalesce(st, '{"tone":"professional","length":"normal","note":""}'::jsonb),
    'confirm_tools', coalesce(esc -> 'confirm_tools', '[]'::jsonb),
    'max_changes_per_hour', coalesce((esc ->> 'max_changes_per_hour')::int, 60),
    'changes_last_hour', (select count(*) from public.ai_audit_log l where l.actor_id = a.o_uid and l.result = 'ok' and l.created_at > now() - interval '1 hour'
      and l.tool in ('add_task','set_task_status','submit_application','update_application_status','update_recruitment_config')));
end $$;
revoke all on function public.mcp_policy from public;
grant execute on function public.mcp_policy to anon, authenticated, service_role;

-- The tool server calls this when it stops a change because the hourly limit was reached.
create function public.mcp_limit_hit(p_hash text, p_tool text) returns void language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  insert into public.ai_audit_log (actor_id, token_id, tool, result) values (a.o_uid, a.o_token, left(p_tool, 60), 'denied');
  perform public.ai_raise_alert('limit_hit', a.o_uid, p_tool, 'The hourly limit of AI changes for this person was reached.');
end $$;
revoke all on function public.mcp_limit_hit from public;
grant execute on function public.mcp_limit_hit to anon, authenticated, service_role;

-- The same style for the careers interviewer (server only).
create function public.ai_style() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.ai_settings where key = 'style'), '{"tone":"professional","length":"normal","note":""}'::jsonb);
$$;
revoke all on function public.ai_style from public, anon, authenticated;
grant execute on function public.ai_style to service_role;
