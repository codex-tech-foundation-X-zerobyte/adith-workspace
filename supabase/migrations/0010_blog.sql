-- Blog: HQ writes posts; visitors read only the published ones.
create type public.post_status as enum ('draft','published');

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  title text not null check (char_length(title) between 3 and 160),
  excerpt text check (char_length(excerpt) <= 300),
  body text not null default '' check (char_length(body) <= 50000),
  status public.post_status not null default 'draft',
  published_at timestamptz,
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.posts (status, published_at desc);

create function public.posts_before_write() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger posts_stamp before insert or update on public.posts for each row execute function public.posts_before_write();

create function public.audit_post() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.log_event('post.deleted','post',old.id::text,null,jsonb_build_object('title',old.title));
    return old;
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    perform public.log_event(case when new.status = 'published' then 'post.published' when tg_op = 'INSERT' then 'post.created' else 'post.unpublished' end,
      'post',new.id::text,null,jsonb_build_object('title',new.title));
  end if;
  return new;
end $$;
create trigger posts_audit after insert or update or delete on public.posts for each row execute function public.audit_post();

alter table public.posts enable row level security;
create policy posts_public_read on public.posts for select to anon, authenticated
  using ((status = 'published' and published_at <= now()) or public.is_hq());
create policy posts_hq_write on public.posts for all to authenticated using (public.is_hq()) with check (public.is_hq());
