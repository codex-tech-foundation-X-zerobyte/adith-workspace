-- Careers: public job applications with an optional CV. Anyone can apply to a published role; only that company's admins can read them.
create table public.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.job_openings(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 5 and 200 and email like '%_@_%._%'),
  phone text check (char_length(phone) <= 40),
  link text check (char_length(link) <= 300),
  cover_note text check (char_length(cover_note) <= 4000),
  cv_path text,
  consent boolean not null check (consent),
  created_at timestamptz not null default now()
);
create index on public.job_applications (job_id);
alter table public.job_applications enable row level security;

create policy apps_apply on public.job_applications for insert to anon, authenticated
  with check (consent and exists (select 1 from public.job_openings j where j.id = job_id and j.published));
create policy apps_read on public.job_applications for select to authenticated
  using (exists (select 1 from public.job_openings j where j.id = job_id and public.is_company_admin(j.company_id)));

-- private bucket for CVs, 5 MB per file; files live under <job id>/<file>
insert into storage.buckets (id, name, public, file_size_limit) values ('applications', 'applications', false, 5242880)
  on conflict (id) do nothing;
create policy cv_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'applications' and exists (select 1 from public.job_openings j where j.id::text = (storage.foldername(name))[1] and j.published));
create policy cv_read on storage.objects for select to authenticated
  using (bucket_id = 'applications' and exists (select 1 from public.job_openings j where j.id::text = (storage.foldername(name))[1] and public.is_company_admin(j.company_id)));
