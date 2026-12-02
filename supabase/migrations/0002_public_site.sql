-- Public site data: job openings (public read) and contact messages (public write, HQ read)
create table public.job_openings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 140),
  department text, location text, description text,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.job_openings (company_id);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 5 and 200 and email like '%_@_%._%'),
  message text not null check (char_length(message) between 5 and 4000),
  created_at timestamptz not null default now()
);

alter table public.job_openings enable row level security;
alter table public.contact_messages enable row level security;

create policy jobs_public_read on public.job_openings for select to anon, authenticated using (published);
create policy jobs_manage on public.job_openings for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

-- anyone may send a message; only HQ can read them; nobody can edit or delete through the API
create policy contact_send on public.contact_messages for insert to anon, authenticated with check (true);
create policy contact_read_hq on public.contact_messages for select to authenticated using (public.is_hq());
revoke update, delete on public.contact_messages from anon, authenticated;
-- visitors may read jobs but only the columns of published rows, and may see company names for the listing
create policy companies_public_names on public.companies for select to anon using (true);
revoke all on public.companies from anon;
grant select (slug, name, accent) on public.companies to anon;
