-- Marketplace: independent sellers (not part of the company tree) list website and app templates.
-- HQ approves sellers and reviews each template and its code before it goes public. Nothing is public until HQ approves.
create type public.vendor_status as enum ('pending','approved','rejected','suspended');
create type public.template_status as enum ('draft','submitted','approved','rejected','delisted');

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 70),
  bio text check (char_length(bio) <= 1000),
  website text check (website is null or website ~ '^https://[^\s]+$'),
  status public.vendor_status not null default 'pending',
  review_note text check (char_length(review_note) <= 1000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 90),
  title text not null check (char_length(title) between 3 and 120),
  category text not null check (category in ('website','app','component','other')),
  summary text not null check (char_length(summary) between 10 and 300),
  description text check (char_length(description) <= 10000),
  price_cents int not null default 0 check (price_cents between 0 and 10000000),
  demo_url text check (demo_url is null or demo_url ~ '^https://[^\s]+$'),
  code_path text,
  status public.template_status not null default 'draft',
  review_note text check (char_length(review_note) <= 1000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.templates (status, created_at desc);
create index on public.templates (vendor_id);

create table public.template_inquiries (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.templates(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  message text check (char_length(message) <= 2000),
  created_at timestamptz not null default now()
);

-- status and review fields can only change through the review functions below (they raise a flag for the current transaction)
create function public.vendors_guard() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.reviewing', true), '') <> 'on' then
    if new.status is distinct from old.status or new.review_note is distinct from old.review_note
       or new.reviewed_at is distinct from old.reviewed_at or new.user_id is distinct from old.user_id or new.slug is distinct from old.slug then
      raise exception 'not allowed';
    end if;
  end if;
  return new;
end $$;
create trigger vendors_guard before update on public.vendors for each row execute function public.vendors_guard();

create function public.templates_guard() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if coalesce(current_setting('app.reviewing', true), '') <> 'on' then
    if new.status is distinct from old.status or new.review_note is distinct from old.review_note
       or new.reviewed_at is distinct from old.reviewed_at or new.vendor_id is distinct from old.vendor_id or new.slug is distinct from old.slug then
      raise exception 'not allowed';
    end if;
    if old.status not in ('draft','rejected') then raise exception 'locked while submitted or live'; end if;
    if old.status = 'rejected' then new.status := 'draft'; end if;  -- editing a rejected template reopens it as a draft
  end if;
  return new;
end $$;
create trigger templates_guard before update on public.templates for each row execute function public.templates_guard();

create function public.is_vendor_owner(vid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vendors v where v.id = vid and v.user_id = auth.uid());
$$;

create function public.inquiry_set_vendor() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select vendor_id into new.vendor_id from public.templates where id = new.template_id and status = 'approved';
  if new.vendor_id is null then raise exception 'not available'; end if;
  return new;
end $$;
create trigger inquiry_vendor before insert on public.template_inquiries for each row execute function public.inquiry_set_vendor();

alter table public.vendors enable row level security;
alter table public.templates enable row level security;
alter table public.template_inquiries enable row level security;

create policy vendors_read on public.vendors for select to anon, authenticated
  using (status = 'approved' or user_id = auth.uid() or public.is_hq());
create policy vendors_apply on public.vendors for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and review_note is null);
create policy vendors_edit on public.vendors for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy templates_read on public.templates for select to anon, authenticated
  using ((status = 'approved' and exists (select 1 from public.vendors v where v.id = vendor_id and v.status = 'approved'))
         or public.is_vendor_owner(vendor_id) or public.is_hq());
create policy templates_add on public.templates for insert to authenticated
  with check (status = 'draft' and code_path is null and exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = auth.uid() and v.status = 'approved'));
create policy templates_edit on public.templates for update to authenticated
  using (public.is_vendor_owner(vendor_id)) with check (public.is_vendor_owner(vendor_id));
create policy templates_remove on public.templates for delete to authenticated
  using (public.is_vendor_owner(vendor_id) and status in ('draft','rejected'));

create policy inquiries_send on public.template_inquiries for insert to anon, authenticated
  with check (exists (select 1 from public.templates t where t.id = template_id and t.status = 'approved'));
create policy inquiries_read on public.template_inquiries for select to authenticated
  using (public.is_vendor_owner(vendor_id) or public.is_hq());

-- ----- review and submit functions -----
create function public.review_vendor(p_id uuid, p_status public.vendor_status, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.vendors%rowtype;
begin
  if not public.is_hq() then raise exception 'not allowed'; end if;
  if p_status = 'pending' then raise exception 'invalid decision'; end if;
  select * into v from public.vendors where id = p_id for update;
  if not found then raise exception 'unknown vendor'; end if;
  perform set_config('app.reviewing','on',true);
  update public.vendors set status = p_status, review_note = nullif(left(coalesce(p_note,''),1000),''), reviewed_at = now() where id = p_id;
  perform public.log_event('vendor.'||p_status::text,'vendor',p_id::text,null,jsonb_build_object('name',v.display_name));
end $$;

create function public.submit_template(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.templates%rowtype;
begin
  select * into t from public.templates where id = p_id for update;
  if not found or not public.is_vendor_owner(t.vendor_id) then raise exception 'not allowed'; end if;
  if t.status not in ('draft','rejected') then raise exception 'already submitted'; end if;
  if t.code_path is null then raise exception 'upload the code first'; end if;
  if not exists (select 1 from public.vendors v where v.id = t.vendor_id and v.status = 'approved') then raise exception 'seller not approved'; end if;
  perform set_config('app.reviewing','on',true);
  update public.templates set status = 'submitted', review_note = null where id = p_id;
  perform public.log_event('template.submitted','template',p_id::text,null,jsonb_build_object('title',t.title));
end $$;

create function public.review_template(p_id uuid, p_status public.template_status, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.templates%rowtype;
begin
  if not public.is_hq() then raise exception 'not allowed'; end if;
  select * into t from public.templates where id = p_id for update;
  if not found then raise exception 'unknown template'; end if;
  if not ((t.status = 'submitted' and p_status in ('approved','rejected')) or (t.status = 'approved' and p_status = 'delisted')) then
    raise exception 'invalid change'; end if;
  perform set_config('app.reviewing','on',true);
  update public.templates set status = p_status, review_note = nullif(left(coalesce(p_note,''),1000),''), reviewed_at = now() where id = p_id;
  perform public.log_event('template.'||p_status::text,'template',p_id::text,null,jsonb_build_object('title',t.title));
end $$;

create function public.audit_vendor_applied() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_event('vendor.applied','vendor',new.id::text,null,jsonb_build_object('name',new.display_name));
  return new;
end $$;
create trigger vendors_audit after insert on public.vendors for each row execute function public.audit_vendor_applied();

revoke all on function public.review_vendor, public.submit_template, public.review_template from public, anon;
grant execute on function public.review_vendor, public.submit_template, public.review_template to authenticated;

-- ----- private storage for the code archives (the seller and HQ can read them; nobody else) -----
insert into storage.buckets (id, name, public, file_size_limit)
values ('template-code','template-code',false,26214400) on conflict (id) do nothing;
create policy tcode_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'template-code' and exists (select 1 from public.vendors v where v.id::text = (storage.foldername(name))[1] and v.user_id = auth.uid()));
create policy tcode_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'template-code' and (public.is_hq() or exists (select 1 from public.vendors v where v.id::text = (storage.foldername(name))[1] and v.user_id = auth.uid())));
create policy tcode_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'template-code' and exists (select 1 from public.vendors v where v.id::text = (storage.foldername(name))[1] and v.user_id = auth.uid()));
