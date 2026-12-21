-- Super Monitor per company (Samuel, 21 Dec 2026): every private company
-- has its own monitor showing only its projects; HQ monitor shows only
-- HQ/general projects the co-founders run together. General monitor
-- projects have company_id null (same shape as general projects, 0061).
-- Existing monitor projects keep their company tag (all five live ones
-- are Sephry products, so they now list in Sephry's monitor, not HQ).
-- Ingest keys and reporting are untouched; this is display/access scope.
alter table public.monitor_projects alter column company_id drop not null;
create unique index if not exists monitor_projects_general_name
  on public.monitor_projects (name) where company_id is null;

drop policy if exists mp_read on public.monitor_projects;
create policy mp_read on public.monitor_projects for select to authenticated
  using ((company_id is not null and public.is_staff(company_id))
      or (company_id is null and public.is_hq()));
drop policy if exists mp_write on public.monitor_projects;
create policy mp_write on public.monitor_projects for all to authenticated
  using ((company_id is not null and public.is_company_admin(company_id))
      or (company_id is null and public.is_hq()))
  with check ((company_id is not null and public.is_company_admin(company_id))
           or (company_id is null and public.is_hq()));
drop policy if exists mk_admin on public.monitor_keys;
create policy mk_admin on public.monitor_keys for all to authenticated
  using (exists (select 1 from public.monitor_projects p where p.id = project_id
                 and ((p.company_id is not null and public.is_company_admin(p.company_id))
                   or (p.company_id is null and public.is_hq()))))
  with check (exists (select 1 from public.monitor_projects p where p.id = project_id
                 and ((p.company_id is not null and public.is_company_admin(p.company_id))
                   or (p.company_id is null and public.is_hq()))));
