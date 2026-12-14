-- What a person's own AI assistants have done, for the AI and MCP page. Each person sees only their own activity;
-- the full log stays with HQ.
create function public.my_ai_activity(p_limit int default 15) returns table (tool text, result text, approval text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.tool, l.result, l.approval, l.created_at from public.ai_audit_log l
  where l.actor_id = auth.uid() order by l.created_at desc limit least(greatest(p_limit, 1), 50);
$$;
create function public.my_ai_usage() returns table (total int, done int, refused int, waiting int, failed int)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, (count(*) filter (where result = 'ok'))::int, (count(*) filter (where result = 'denied'))::int,
         (count(*) filter (where result = 'needs_confirmation'))::int, (count(*) filter (where result = 'error'))::int
  from public.ai_audit_log where actor_id = auth.uid() and created_at >= date_trunc('month', now());
$$;
revoke all on function public.my_ai_activity, public.my_ai_usage from public, anon;
grant execute on function public.my_ai_activity, public.my_ai_usage to authenticated;
