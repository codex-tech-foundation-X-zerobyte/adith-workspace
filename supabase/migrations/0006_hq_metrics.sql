-- Group-wide numbers for the HQ overview. Only HQ people get an answer; everyone else gets nothing.
create function public.hq_company_metrics()
returns table (
  company_id uuid, slug text, name text, accent text,
  people int, active_projects int, tasks_open int, tasks_done int, tasks_overdue int,
  approvals_pending int, oldest_pending_days int, documents int, messages_7d int
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.slug, c.name, c.accent,
    (select count(distinct m.user_id)::int from public.memberships m where m.company_id = c.id),
    (select count(*)::int from public.projects p where p.company_id = c.id and p.status = 'active'),
    (select count(*)::int from public.tasks t where t.company_id = c.id and t.status <> 'done'),
    (select count(*)::int from public.tasks t where t.company_id = c.id and t.status = 'done'),
    (select count(*)::int from public.tasks t where t.company_id = c.id and t.status <> 'done' and t.due_date < current_date),
    (select count(*)::int from public.approvals a where a.company_id = c.id and a.status = 'pending'),
    coalesce((select (current_date - min(a.created_at)::date)::int from public.approvals a where a.company_id = c.id and a.status = 'pending'), 0),
    (select count(*)::int from public.documents d where d.company_id = c.id),
    (select count(*)::int from public.messages x where x.company_id = c.id and x.created_at > now() - interval '7 days')
  from public.companies c
  where public.is_hq()
  order by c.slug;
$$;
revoke all on function public.hq_company_metrics from public, anon;
grant execute on function public.hq_company_metrics to authenticated;

-- how many audited actions happened each day (last p_days days, empty days included)
create function public.hq_daily_activity(p_days int default 14)
returns table (day date, events int)
language sql stable security definer set search_path = '' as $$
  select d::date, (select count(*)::int from public.audit_log l where l.created_at::date = d::date)
  from generate_series(current_date - (least(greatest(p_days,1),90) - 1), current_date, interval '1 day') d
  where public.is_hq()
  order by 1;
$$;
revoke all on function public.hq_daily_activity from public, anon;
grant execute on function public.hq_daily_activity to authenticated;
