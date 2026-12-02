-- Website content managed from the HQ workspace: company profiles, team, services and work (case studies).
-- Published rows show on the public pages without any code change.
alter table public.companies add column if not exists public_description text check (char_length(public_description) <= 1200), add column if not exists public_image text;

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  role_title text check (char_length(role_title) <= 120),
  company_id uuid references public.companies(id) on delete set null, -- empty = the group
  bio text check (char_length(bio) <= 1200),
  photo_path text,
  sort int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.site_services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  summary text check (char_length(summary) <= 600),
  company_ids uuid[] not null default '{}',
  sort int not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.case_studies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  title text not null check (char_length(title) between 3 and 160),
  client text check (char_length(client) <= 120),
  year text check (char_length(year) <= 12),
  company_id uuid references public.companies(id) on delete set null,
  summary text check (char_length(summary) <= 400),
  body text check (char_length(body) <= 50000),
  image_path text,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.team_members enable row level security;
alter table public.site_services enable row level security;
alter table public.case_studies enable row level security;
do $$ declare t text; begin
  foreach t in array array['team_members','site_services','case_studies'] loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (published or public.is_hq())', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_hq())', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_hq()) with check (public.is_hq())', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_hq())', t || '_del', t);
  end loop;
end $$;
create policy companies_site_update on public.companies for update to authenticated using (public.is_hq()) with check (public.is_hq());

-- public bucket for the pictures (5 MB each); only HQ can add or change files
insert into storage.buckets (id, name, public, file_size_limit) values ('site-media', 'site-media', true, 5242880) on conflict (id) do nothing;
create policy site_media_write on storage.objects for insert to authenticated with check (bucket_id = 'site-media' and public.is_hq());
create policy site_media_update on storage.objects for update to authenticated using (bucket_id = 'site-media' and public.is_hq());
create policy site_media_delete on storage.objects for delete to authenticated using (bucket_id = 'site-media' and public.is_hq());
