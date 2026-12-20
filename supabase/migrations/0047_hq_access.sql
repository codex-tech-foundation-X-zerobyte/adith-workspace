-- HQ access model (Samuel, 20 Dec 2026): the three co-founders get HQ plus
-- all three companies (Sephry, Sterling, Rizzbase) as group_admin, with
-- company_admin of their own main company. group_owner stays Samuel alone:
-- only the group owner may grant/revoke group-level membership, and nobody
-- can create or modify a group_owner row through the app (service role only).
create or replace function public.is_group_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.user_id = auth.uid() and m.company_id is null and m.role = 'group_owner');
$$;
revoke all on function public.is_group_owner() from public, anon;
grant execute on function public.is_group_owner() to authenticated, service_role;

drop policy if exists memberships_write on public.memberships;
-- Insert: group-level rows only by group owner and only as group_admin;
-- company rows by HQ/company admin, never with a group role.
create policy memberships_insert on public.memberships for insert to authenticated
  with check (
    (company_id is null and role = 'group_admin' and public.is_group_owner())
    or (company_id is not null and role in ('company_admin','manager','member','client','vendor')
        and public.is_company_admin(company_id)
        and (role <> 'company_admin' or public.is_hq()))
  );
-- Update: group rows only by group owner, staying group_admin; company rows
-- by HQ/company admin, staying company roles. Owner row is untouchable here.
create policy memberships_update on public.memberships for update to authenticated
  using (
    (company_id is null and role = 'group_admin' and public.is_group_owner())
    or (company_id is not null and public.is_company_admin(company_id))
  )
  with check (
    (company_id is null and role = 'group_admin' and public.is_group_owner())
    or (company_id is not null and role in ('company_admin','manager','member','client','vendor')
        and public.is_company_admin(company_id)
        and (role <> 'company_admin' or public.is_hq()))
  );
-- Delete: same boundaries; the group_owner row can never be deleted via app.
create policy memberships_delete on public.memberships for delete to authenticated
  using (
    (company_id is null and role = 'group_admin' and public.is_group_owner())
    or (company_id is not null and public.is_company_admin(company_id))
  );
