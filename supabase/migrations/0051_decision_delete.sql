-- Decisions can be deleted from the workspace (Samuel, 20 Dec 2026):
-- the person who wrote it, or a company admin / HQ (can_approve includes HQ).
create policy office_decisions_delete on public.office_decisions
  for delete to authenticated
  using (created_by = auth.uid() or public.can_approve(company_id));
