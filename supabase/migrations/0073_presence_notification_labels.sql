-- Presence notifications must say check-in or check-out unmistakably.
-- Same trigger/logic as 0057; only the titles gain an explicit prefix.
create or replace function public.notify_presence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text := public.person_name(new.user_id);
        dept text; body text; checked_in boolean; checked_out boolean;
begin
  checked_in := new.status <> 'offline' and new.checked_in_at is not null and (
    tg_op = 'INSERT' or old.status = 'offline' or old.checked_in_at is null
    or old.checked_out_at is not null
    or (old.checked_in_at at time zone 'Africa/Lagos')::date
       < (new.checked_in_at at time zone 'Africa/Lagos')::date);
  checked_out := tg_op = 'UPDATE' and new.status = 'offline'
    and old.status <> 'offline' and old.checked_in_at is not null;
  if not (checked_in or checked_out) then return new; end if;
  select d.name into dept from public.departments d where d.id = new.department_id;
  if checked_in then
    body := coalesce(dept || ' department · ', '')
         || coalesce(public.company_name(new.company_id), 'ADITH')
         || case when new.planned_until is not null
              then ' · staying until ' || to_char(new.planned_until at time zone 'Africa/Lagos', 'HH12:MI AM')
              else '' end;
    if new.company_id is not null then
      perform public.notify_company(new.company_id, 'presence', 'Check-in: ' || who || ' checked in today', body,
        '/department', new.user_id, null, '/office');
    else
      perform public.notify_all_staff('presence', 'Check-in: ' || who || ' checked in today', body, '/office', new.user_id);
    end if;
  else
    body := coalesce(dept || ' department · ', '') || coalesce(public.company_name(new.company_id), 'ADITH');
    if new.company_id is not null then
      perform public.notify_company(new.company_id, 'presence', 'Check-out: ' || who || ' checked out', body,
        '/department', new.user_id, null, '/office');
    else
      perform public.notify_all_staff('presence', 'Check-out: ' || who || ' checked out', body, '/office', new.user_id);
    end if;
  end if;
  return new;
exception when others then return new;
end $$;
revoke all on function public.notify_presence() from public, anon, authenticated;
