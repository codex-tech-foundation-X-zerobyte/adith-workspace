-- GitHub integration: a project can be linked to one repository (owner/name). Only the name is stored, never a token.
alter table public.projects add column github_repo text
  check (github_repo is null or github_repo ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$');

create function public.audit_project_repo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.github_repo is distinct from old.github_repo then
    perform public.log_event(case when new.github_repo is null then 'project.repo_unlinked' else 'project.repo_linked' end,
      'project', new.id::text, new.company_id, jsonb_build_object('name', new.name, 'repo', coalesce(new.github_repo, old.github_repo)));
  end if;
  return new;
end $$;
create trigger projects_repo_audit after update of github_repo on public.projects for each row execute function public.audit_project_repo();
