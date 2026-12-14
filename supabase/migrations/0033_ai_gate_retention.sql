-- 1. The older assistant tools (projects, tasks, approvals, meetings) now sit under the same switches, autonomy level and role rules
--    as the recruitment tools. The endpoint calls mcp_gate before running any of them.
-- 2. Retention for failed careers interviews: HQ sets how long they are kept and can delete older ones.

update public.ai_settings set value = value || '{
  "whoami":         {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_projects":  {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "get_project":    {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_tasks":     {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_approvals": {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "list_meetings":  {"enabled":true,"kind":"read",   "roles":["staff","hr","hq"]},
  "add_task":       {"enabled":true,"kind":"execute","roles":["staff","hr","hq"]},
  "set_task_status":{"enabled":true,"kind":"execute","roles":["staff","hr","hq"]}
}'::jsonb where key = 'tools';

create function public.mcp_gate(p_hash text, p_tool text) returns void language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, p_tool);
end $$;
revoke all on function public.mcp_gate from public;
grant execute on function public.mcp_gate to anon, authenticated, service_role;

update public.ai_settings set value = jsonb_set(value, '{retention_days}', '365') where key = 'recruitment';

-- deletes failed and abandoned interviews (and device records of people who are not blocked) older than the given number of days
create function public.careers_purge(p_days int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; d int;
begin
  if not public.is_hq() then raise exception 'Only HQ can delete interview records.'; end if;
  if p_days is null or p_days < 30 then raise exception 'Keep records for at least 30 days.'; end if;
  delete from public.careers_interviews where status in ('not_passed','abandoned') and created_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  delete from public.careers_devices where last_seen < now() - make_interval(days => p_days)
    and not exists (select 1 from public.careers_blocklist b where b.kind = 'device' and b.value = careers_devices.id::text and b.lifted_at is null);
  get diagnostics d = row_count;
  perform public.log_event('careers.purge', 'careers', p_days::text, null, jsonb_build_object('interviews', n, 'devices', d));
  return jsonb_build_object('interviews', n, 'devices', d);
end $$;
revoke all on function public.careers_purge from public, anon; grant execute on function public.careers_purge to authenticated;
