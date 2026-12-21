-- Batch C (Samuel, 21 Dec 2026): profile editing with a picture, chat
-- reactions, and a clear admin password-reset rule.
-- Additive only. profiles already carries full_name/avatar_url/job_title/
-- phone/location/bio/skills (0001 + 0046) and update is self-only (0001);
-- what was missing is the picture storage, colleagues being able to SEE a
-- profile (avatar/bio) across the workspace, and any UI. This migration
-- adds the storage + read rule; the UI is in the app.

-- 1. Colleagues can read each other's profile ------------------------------
-- Until now a profile was readable only by its owner, HQ, or a company
-- admin of their company, so a worker could not see a colleague's name,
-- picture or bio anywhere the app reads profiles directly. Staff of the
-- same company, and HQ founders to/from staff, may now read. Clients and
-- vendors gain nothing, and nobody gains write: update stays self-only.
create or replace function public.shares_workspace(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select target is not null and auth.uid() is not null and (
    -- same company, both staff
    exists (select 1
            from public.memberships mine
            join public.memberships theirs on theirs.company_id = mine.company_id
            where mine.user_id = auth.uid() and theirs.user_id = target
              and mine.company_id is not null
              and mine.role in ('company_admin','manager','member')
              and theirs.role in ('company_admin','manager','member'))
    -- I am HQ and they are staff somewhere, or they are HQ and I am staff
    or (public.is_hq() and exists (select 1 from public.memberships m
            where m.user_id = target and m.role not in ('client','vendor')))
    or (exists (select 1 from public.memberships m
            where m.user_id = target and m.company_id is null
              and m.role in ('group_owner','group_admin'))
        and exists (select 1 from public.memberships m
            where m.user_id = auth.uid() and m.role not in ('client','vendor')))
  );
$$;
revoke all on function public.shares_workspace(uuid) from public, anon;
grant execute on function public.shares_workspace(uuid) to authenticated, service_role;

drop policy if exists profiles_colleagues on public.profiles;
create policy profiles_colleagues on public.profiles
  for select to authenticated using (public.shares_workspace(id));

-- A profile picture must be the person's own upload in the avatars bucket
-- (or cleared). No hot-linked external images, no pointing at someone
-- else's picture. Service role (auth sync / invite) is exempt.
create or replace function public.profiles_guard_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.avatar_url is distinct from old.avatar_url
     and new.avatar_url is not null and btrim(new.avatar_url) <> ''
     and new.avatar_url !~ ('/storage/v1/object/public/avatars/' || new.id::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'Profile picture must be your own upload.' using errcode = '42501';
  end if;
  if new.avatar_url is not null and btrim(new.avatar_url) = '' then new.avatar_url := null; end if;
  return new;
end $$;
drop trigger if exists profiles_guard_avatar on public.profiles;
create trigger profiles_guard_avatar before update on public.profiles
  for each row execute function public.profiles_guard_avatar();

-- Sensible field sizes (existing rows are far inside these).
alter table public.profiles
  add column if not exists avatar_url text;
do $$ begin
  alter table public.profiles add constraint profiles_full_name_len
    check (full_name is null or char_length(full_name) <= 120);
exception when duplicate_object then null; end $$;

-- 2. Avatars storage ---------------------------------------------------------
-- Public-read bucket: a staff picture is shown all over the workspace
-- (sidebar, people, chat, meetings, presence) and must load as a plain
-- image. Writing is own-folder only: <your user id>/<file>. 2 MB, images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152,
        array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects
  for select to public using (bucket_id = 'avatars');
drop policy if exists avatars_own_insert on storage.objects;
create policy avatars_own_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_own_update on storage.objects;
create policy avatars_own_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_own_delete on storage.objects;
create policy avatars_own_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. Who may reset someone's password ---------------------------------------
-- The reset link is a full account takeover token, so the rule is tight
-- and respects Batch B read-only: the group owner, or a REAL admin of a
-- company the person belongs to. A read-only co-founder (HQ without a
-- staff row / write grant in that company) cannot. Nobody resets their
-- own password this way (they use Change password on their profile),
-- and only the group owner may reset an HQ co-founder.
create or replace function public.can_reset_password_for(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select target is not null and auth.uid() is not null and target <> auth.uid() and (
    public.is_group_owner()
    or (
      not exists (select 1 from public.memberships m
                  where m.user_id = target and m.company_id is null)
      and exists (select 1
                  from public.memberships mine
                  join public.memberships theirs on theirs.company_id = mine.company_id
                  where mine.user_id = auth.uid() and mine.role = 'company_admin'
                    and theirs.user_id = target and mine.company_id is not null)
    )
  );
$$;
revoke all on function public.can_reset_password_for(uuid) from public, anon;
grant execute on function public.can_reset_password_for(uuid) to authenticated, service_role;

-- 4. Chat reactions ----------------------------------------------------------
-- One row per person per emoji per message. Channel messages and direct
-- messages are separate tables, so kind says which one message_id means.
-- Reading/writing follows the thread itself; reacting in a company
-- channel is a write there, so Batch B read-only founders cannot react
-- in another company's channel (they can still read). DMs/groups are not
-- company-scoped. Emoji set is small and fixed (no emoji icons in the UI
-- chrome; these are message reactions a person chooses).
create table if not exists public.chat_reactions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('channel','dm')),
  message_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','🎉','👀','🙏')),
  created_at timestamptz not null default now(),
  unique (kind, message_id, user_id, emoji)
);
create index if not exists chat_reactions_message on public.chat_reactions (kind, message_id);

create or replace function public.chat_message_company(p_kind text, p_message uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when p_kind = 'channel'
    then (select company_id from public.messages where id = p_message)
    else null end;
$$;
create or replace function public.can_read_chat_message(p_kind text, p_message uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_kind = 'channel' then exists (
      select 1 from public.messages m where m.id = p_message and public.is_staff(m.company_id))
    when p_kind = 'dm' then exists (
      select 1 from public.direct_messages d
      where d.id = p_message and public.is_conversation_member(d.conversation_id))
    else false end;
$$;
revoke all on function public.chat_message_company(text, uuid),
              public.can_read_chat_message(text, uuid) from public, anon;
grant execute on function public.chat_message_company(text, uuid),
              public.can_read_chat_message(text, uuid) to authenticated, service_role;

alter table public.chat_reactions enable row level security;
drop policy if exists chat_reactions_read on public.chat_reactions;
create policy chat_reactions_read on public.chat_reactions
  for select to authenticated
  using (public.can_read_chat_message(kind, message_id));
drop policy if exists chat_reactions_add on public.chat_reactions;
create policy chat_reactions_add on public.chat_reactions
  for insert to authenticated
  with check (user_id = auth.uid()
              and public.can_read_chat_message(kind, message_id)
              and not public.founder_readonly(public.chat_message_company(kind, message_id)));
drop policy if exists chat_reactions_remove on public.chat_reactions;
create policy chat_reactions_remove on public.chat_reactions
  for delete to authenticated
  using (user_id = auth.uid()
         and not public.founder_readonly(public.chat_message_company(kind, message_id)));
revoke update on public.chat_reactions from authenticated;
revoke all on public.chat_reactions from anon;

do $$ begin
  alter publication supabase_realtime add table public.chat_reactions;
exception when others then null; end $$;

-- 5. Read-only guard hole found by the Batch C chat test --------------------
-- guard_founder_readonly (0055) runs BEFORE the *_set_company triggers
-- (trigger name order), so an insert that leaves company_id to be filled
-- from its parent — chat messages above all (channel_id only), also
-- tasks/task_comments/meeting_actions/client_request_replies — was seen
-- with company_id null and waved through: a read-only co-founder could
-- post in another company's channel. Resolve the company from the parent
-- row when company_id is not set yet. Same function, same modes.
create or replace function public.guard_founder_readonly()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  mode text := tg_argv[0];
  rowj jsonb := to_jsonb(coalesce(new, old));
  cid uuid;
  parent text[];
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if mode = 'id' then
    if tg_op = 'INSERT' then return new; end if;
    if tg_op = 'DELETE' and not public.is_group_owner() then
      raise exception 'Only the group owner can delete a company.' using errcode = '42501';
    end if;
    cid := (rowj ->> 'id')::uuid;
  elsif mode = 'membership' then
    cid := (rowj ->> 'company_id')::uuid;
    if cid is null then return coalesce(new, old); end if;
    if public.is_real_company_admin(cid) then return coalesce(new, old); end if;
    if public.is_group_owner() and not exists (
         select 1 from public.memberships m
         where m.company_id = cid and m.role = 'company_admin') then
      return coalesce(new, old);
    end if;
    raise exception 'Read-only here: only this company''s own admin manages its people. Ask the company owner for write access or a staff invite.'
      using errcode = '42501';
  elsif mode like 'parent:%' then
    parent := string_to_array(mode, ':');
    execute format('select company_id from public.%I where id = $1', parent[2])
      into cid using (rowj ->> parent[3])::uuid;
  else
    if mode = 'insert_company' and tg_op <> 'INSERT' then return coalesce(new, old); end if;
    cid := (rowj ->> 'company_id')::uuid;
    if cid is null then
      -- company_id is filled by a later trigger from the parent row
      if rowj ? 'channel_id' and (rowj ->> 'channel_id') is not null then
        select company_id into cid from public.channels where id = (rowj ->> 'channel_id')::uuid;
      elsif rowj ? 'project_id' and (rowj ->> 'project_id') is not null then
        select company_id into cid from public.projects where id = (rowj ->> 'project_id')::uuid;
      elsif rowj ? 'meeting_id' and (rowj ->> 'meeting_id') is not null then
        select company_id into cid from public.meetings where id = (rowj ->> 'meeting_id')::uuid;
      elsif rowj ? 'task_id' and (rowj ->> 'task_id') is not null then
        select company_id into cid from public.tasks where id = (rowj ->> 'task_id')::uuid;
      elsif rowj ? 'request_id' and (rowj ->> 'request_id') is not null then
        select company_id into cid from public.client_requests where id = (rowj ->> 'request_id')::uuid;
      end if;
    end if;
  end if;
  if cid is not null and public.founder_readonly(cid) then
    raise exception 'Read-only here: co-founders can view this company but not change anything. Ask the company owner to grant write access or invite you as staff.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
