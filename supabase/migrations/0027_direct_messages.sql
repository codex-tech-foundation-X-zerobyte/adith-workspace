-- Direct messages between people. Before this, chat only existed as company channels, and HQ had no chat page at all,
-- so there was no way to message one person. A conversation is private to its two members.
-- Nobody writes these tables directly except to post a message: conversations are made by start_direct(), which also
-- stops two people ending up with two separate threads.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  dm_key text not null unique,                      -- the two people's ids, sorted: one thread per pair
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index on public.conversation_members (user_id);
create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.direct_messages (conversation_id, created_at desc);

create function public.is_staff_anywhere(p_uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = p_uid and m.role not in ('client','vendor'));
$$;
create function public.is_conversation_member(p_conv uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_members m where m.conversation_id = p_conv and m.user_id = auth.uid());
$$;
-- the posting rule below runs as the signed-in person, so the helpers it calls must be runnable by them
create function public.i_am_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff_anywhere(auth.uid());
$$;
revoke all on function public.is_staff_anywhere from public, anon, authenticated;
revoke all on function public.is_conversation_member, public.i_am_staff from public, anon;
grant execute on function public.is_conversation_member, public.i_am_staff to authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.direct_messages enable row level security;
create policy conv_read on public.conversations for select to authenticated using (public.is_conversation_member(id));
create policy convm_read on public.conversation_members for select to authenticated using (public.is_conversation_member(conversation_id));
create policy convm_read_mark on public.conversation_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dm_read on public.direct_messages for select to authenticated using (public.is_conversation_member(conversation_id));
create policy dm_post on public.direct_messages for insert to authenticated
  with check (author_id = auth.uid() and public.is_conversation_member(conversation_id) and public.i_am_staff());
revoke insert, update, delete on public.conversations, public.conversation_members from authenticated;
revoke update, delete on public.direct_messages from authenticated;
revoke all on public.conversations, public.conversation_members, public.direct_messages from anon;

-- open (or find) the thread with one person
create function public.start_direct(p_other uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); k text; cid uuid;
begin
  if me is null or not public.is_staff_anywhere(me) then raise exception 'Only team members can send direct messages.'; end if;
  if p_other is null or p_other = me then raise exception 'Choose someone else to message.'; end if;
  if not public.is_staff_anywhere(p_other) then raise exception 'You can only message team members.'; end if;
  k := case when me::text < p_other::text then me::text || ':' || p_other::text else p_other::text || ':' || me::text end;
  select id into cid from public.conversations where dm_key = k;
  if cid is null then
    insert into public.conversations (dm_key, created_by) values (k, me)
    on conflict (dm_key) do update set dm_key = excluded.dm_key returning id into cid;
    insert into public.conversation_members (conversation_id, user_id) values (cid, me), (cid, p_other) on conflict do nothing;
  end if;
  return cid;
end $$;

-- everyone I can message, with the companies they work in (no email addresses)
create function public.message_directory() returns table (id uuid, name text, companies text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)),
         coalesce(string_agg(distinct c.name, ', ') filter (where c.name is not null), 'Group')
  from public.profiles p
  join public.memberships m on m.user_id = p.id and m.role not in ('client','vendor')
  left join public.companies c on c.id = m.company_id
  where public.is_staff_anywhere(auth.uid()) and p.id <> auth.uid()
  group by p.id, p.full_name, p.email;
$$;

-- my threads: who is on the other end, the last message, and how many I have not read
create function public.my_conversations() returns table (id uuid, other_id uuid, other_name text, last_body text, last_at timestamptz, unread int)
language sql stable security definer set search_path = '' as $$
  select c.id, o.user_id,
         coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1), 'Colleague'),
         (select d.body from public.direct_messages d where d.conversation_id = c.id order by d.created_at desc limit 1),
         coalesce((select max(d.created_at) from public.direct_messages d where d.conversation_id = c.id), c.created_at),
         (select count(*)::int from public.direct_messages d where d.conversation_id = c.id and d.author_id <> auth.uid() and d.created_at > me.last_read_at)
  from public.conversations c
  join public.conversation_members me on me.conversation_id = c.id and me.user_id = auth.uid()
  join public.conversation_members o on o.conversation_id = c.id and o.user_id <> auth.uid()
  left join public.profiles p on p.id = o.user_id
  order by 5 desc;
$$;

create function public.mark_conversation_read(p_conv uuid) returns void language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = now() where conversation_id = p_conv and user_id = auth.uid();
$$;

revoke all on function public.start_direct, public.message_directory, public.my_conversations, public.mark_conversation_read from public, anon;
grant execute on function public.start_direct, public.message_directory, public.my_conversations, public.mark_conversation_read to authenticated;

-- live delivery to open chat windows (the table's own policies decide who hears what)
do $$ begin alter publication supabase_realtime add table public.direct_messages; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages; exception when others then null; end $$;
