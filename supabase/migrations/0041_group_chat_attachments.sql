-- Group chats and file attachments.
-- Groups reuse the direct-message tables: a conversation with a title and up to 50 staff members instead of exactly two.
-- Attachments (up to 5 files of 10 MB each) live in a private storage bucket; a message only keeps their names and paths.

alter table public.conversations
  add column is_group boolean not null default false,
  add column title text check (title is null or char_length(title) between 2 and 60);
alter table public.conversations alter column dm_key drop not null;
alter table public.conversations add constraint conversations_shape
  check ((is_group and dm_key is null and title is not null) or (not is_group and dm_key is not null and title is null));

-- Rules for the attachment list on one message: an array of at most 5 objects {path, name, size}, each path inside the thread's own folder.
create function public.chat_attachments_ok(att jsonb, thread uuid) returns boolean language sql immutable as $$
  select jsonb_typeof(att) = 'array' and jsonb_array_length(att) <= 5 and not exists (
    select 1 from jsonb_array_elements(att) e
    where not (case when jsonb_typeof(e) = 'object'
                     and coalesce(jsonb_typeof(e->'path'), '') = 'string' and coalesce(jsonb_typeof(e->'name'), '') = 'string'
                     and coalesce(jsonb_typeof(e->'size'), '') = 'number' and (e->>'size') ~ '^[0-9]{1,8}$'
               then (e->>'path') like thread::text || '/%' and (e->>'path') not like '%..%' and char_length(e->>'path') <= 300
                    and char_length(e->>'name') between 1 and 120 and (e->>'size')::numeric between 1 and 10485760
               else false end));
$$;

alter table public.messages add column attachments jsonb not null default '[]';
alter table public.direct_messages add column attachments jsonb not null default '[]';
alter table public.messages drop constraint messages_body_check;
alter table public.direct_messages drop constraint direct_messages_body_check;
alter table public.messages add constraint messages_content check (char_length(body) <= 4000 and (char_length(body) >= 1 or jsonb_array_length(attachments) > 0) and public.chat_attachments_ok(attachments, channel_id));
alter table public.direct_messages add constraint dm_content check (char_length(body) <= 4000 and (char_length(body) >= 1 or jsonb_array_length(attachments) > 0) and public.chat_attachments_ok(attachments, conversation_id));

-- Groups ---------------------------------------------------------------------------------------------------------------------
create function public.create_group(p_title text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t text := btrim(coalesce(p_title, '')); ids uuid[]; conv uuid;
begin
  if me is null or not public.i_am_staff() then raise exception 'Only staff can start a group.'; end if;
  if char_length(t) not between 2 and 60 then raise exception 'A group name is 2 to 60 characters.'; end if;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(coalesce(p_members, '{}')) x where x <> me;
  if coalesce(array_length(ids, 1), 0) not between 1 and 49 then raise exception 'Pick 1 to 49 people to add.'; end if;
  if exists (select 1 from unnest(ids) x where not public.is_staff_anywhere(x)) then raise exception 'Only staff can be added to a group.'; end if;
  insert into public.conversations (is_group, title, created_by) values (true, t, me) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) select conv, x from unnest(ids || me) x;
  return conv;
end $$;

create function public.add_group_member(p_conv uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations c join public.conversation_members m on m.conversation_id = c.id and m.user_id = auth.uid() where c.id = p_conv and c.is_group) then raise exception 'You are not in this group.'; end if;
  if not public.is_staff_anywhere(p_user) then raise exception 'Only staff can be added to a group.'; end if;
  if (select count(*) from public.conversation_members where conversation_id = p_conv) >= 50 then raise exception 'A group holds up to 50 people.'; end if;
  insert into public.conversation_members (conversation_id, user_id) values (p_conv, p_user) on conflict do nothing;
end $$;

create function public.leave_group(p_conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations where id = p_conv and is_group) then return; end if;
  delete from public.conversation_members where conversation_id = p_conv and user_id = auth.uid();
  if not exists (select 1 from public.conversation_members where conversation_id = p_conv) then delete from public.conversations where id = p_conv; end if;
end $$;

create function public.group_members(p_conv uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(p.full_name, 'Member') from public.conversation_members m
  left join public.profiles p on p.id = m.user_id
  where m.conversation_id = p_conv
    and exists (select 1 from public.conversation_members me where me.conversation_id = p_conv and me.user_id = auth.uid())
  order by 2;
$$;

-- The list now carries groups too (other_id is null for a group, other_name is its title).
drop function public.my_conversations();
create function public.my_conversations()
returns table (id uuid, other_id uuid, other_name text, last_body text, last_at timestamptz, unread int, is_group boolean, member_count int)
language sql stable security definer set search_path = '' as $$
  select c.id, o.user_id,
    case when c.is_group then c.title else coalesce(p.full_name, 'Member') end,
    (select coalesce(nullif(d.body, ''), 'Sent a file') from public.direct_messages d where d.conversation_id = c.id order by d.created_at desc limit 1),
    (select max(d.created_at) from public.direct_messages d where d.conversation_id = c.id),
    (select count(*)::int from public.direct_messages d where d.conversation_id = c.id and d.author_id <> auth.uid() and d.created_at > me.last_read_at),
    c.is_group,
    (select count(*)::int from public.conversation_members x where x.conversation_id = c.id)
  from public.conversations c
  join public.conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  left join lateral (select x.user_id from public.conversation_members x where x.conversation_id = c.id and x.user_id <> auth.uid() and not c.is_group limit 1) o on true
  left join public.profiles p on p.id = o.user_id
  order by 5 desc nulls last;
$$;

revoke all on function public.create_group, public.add_group_member, public.leave_group, public.group_members, public.my_conversations, public.chat_attachments_ok from public, anon;
grant execute on function public.create_group, public.add_group_member, public.leave_group, public.group_members, public.my_conversations, public.chat_attachments_ok to authenticated;

-- Files ----------------------------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('chat-files', 'chat-files', false, 10485760, array[
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'application/zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']);

-- A file path is "<thread id>/<file name>". You may use the folder if you belong to that conversation or are staff of that channel's company.
create function public.chat_path_ok(p_name text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare t uuid; parts text[] := string_to_array(p_name, '/');
begin
  if auth.uid() is null or array_length(parts, 1) <> 2 then return false; end if;
  begin t := parts[1]::uuid; exception when others then return false; end;
  return exists (select 1 from public.conversation_members m where m.conversation_id = t and m.user_id = auth.uid())
      or exists (select 1 from public.channels c where c.id = t and public.is_staff(c.company_id));
end $$;
revoke all on function public.chat_path_ok from public, anon;
grant execute on function public.chat_path_ok to authenticated;

create policy chat_files_read on storage.objects for select to authenticated using (bucket_id = 'chat-files' and public.chat_path_ok(name));
create policy chat_files_write on storage.objects for insert to authenticated with check (bucket_id = 'chat-files' and public.chat_path_ok(name));
create policy chat_files_delete on storage.objects for delete to authenticated using (bucket_id = 'chat-files' and owner_id = auth.uid()::text);
