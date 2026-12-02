-- News: which company a post belongs to. Empty means the group itself.
alter table public.posts add column company_id uuid references public.companies(id) on delete set null;
create index on public.posts (company_id);
