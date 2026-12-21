-- Batch C (migration 0056): own-profile editing, colleague profile reads,
-- avatar guard, admin reset rule, chat reactions + read-only founder.
-- Asserting version; run inside a transaction and roll back (simulated
-- Samuel/Paul + workers on the real companies).
begin;
create temp table pc_results (check_name text, result text);
grant all on pc_results to authenticated;
do $$
declare
  sephry uuid; rizz uuid; chan uuid; conv uuid; msg uuid; dm uuid;
  sam uuid := gen_random_uuid(); paul uuid := gen_random_uuid();
  w_seph uuid := gen_random_uuid(); w_rizz uuid := gen_random_uuid();
  cli uuid := gen_random_uuid(); n int; ok boolean;
begin
  select id into sephry from public.companies where slug='sephry-tech';
  select id into rizz from public.companies where slug='rizzbase';
  insert into auth.users (id, email) values
    (sam,'sim-c-samuel@test.invalid'),(paul,'sim-c-paul@test.invalid'),
    (w_seph,'sim-c-worker-sephry@test.invalid'),(w_rizz,'sim-c-worker-rizz@test.invalid'),
    (cli,'sim-c-client@test.invalid');
  insert into public.memberships (user_id, company_id, role) values
    (sam,null,'group_owner'),(sam,sephry,'company_admin'),
    (paul,null,'group_admin'),(paul,rizz,'company_admin'),
    (w_seph,sephry,'member'),(w_rizz,rizz,'member'),(cli,sephry,'client');
  select id into chan from public.channels where company_id=sephry and name='general';
  insert into public.messages (channel_id, author_id, body) values (chan, sam, 'batch c test')
    returning id into msg;
  insert into public.conversations (dm_key, created_by) values (w_seph::text||':'||w_rizz::text, w_seph)
    returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv,w_seph),(conv,w_rizz);
  insert into public.direct_messages (conversation_id, author_id, body) values (conv,w_seph,'hi')
    returning id into dm;

  -- worker edits OWN profile (name, bio, phone, own avatar)
  perform set_config('request.jwt.claims', json_build_object('sub',w_seph,'role','authenticated')::text, true);
  set local role authenticated;
  update public.profiles set full_name='Worker Seph', bio='Builds things', phone='+234 800 000 0000',
    avatar_url='https://x.supabase.co/storage/v1/object/public/avatars/'||w_seph::text||'/a1.png'
    where id=w_seph;
  if not found then raise exception 'FAIL worker cannot edit own profile'; end if;
  insert into pc_results values ('worker edits own profile + avatar','ok');
  -- cannot edit someone else's (0 rows under RLS)
  update public.profiles set full_name='Hacked' where id=sam;
  if found then raise exception 'FAIL worker edited samuel profile'; end if;
  insert into pc_results values ('worker cannot edit another profile','refused');
  -- cannot point avatar at someone else's upload / external image
  begin update public.profiles set avatar_url='https://x.supabase.co/storage/v1/object/public/avatars/'||sam::text||'/a.png' where id=w_seph;
    raise exception 'FAIL avatar guard other user'; exception when insufficient_privilege then
    insert into pc_results values ('avatar must be own upload','refused'); end;
  begin update public.profiles set avatar_url='https://evil.example/track.png' where id=w_seph;
    raise exception 'FAIL avatar guard external'; exception when insufficient_privilege then
    insert into pc_results values ('avatar external hotlink','refused'); end;
  -- colleague in same company can read profile; other-company worker cannot
  select count(*) into n from public.profiles where id=sam;
  if n<>1 then raise exception 'FAIL worker cannot read HQ founder profile'; end if;
  select count(*) into n from public.profiles where id=w_rizz;
  if n<>0 then raise exception 'FAIL worker read other-company worker profile'; end if;
  insert into pc_results values ('colleague profile read scoped','ok');
  -- client gains nothing
  perform set_config('request.jwt.claims', json_build_object('sub',cli,'role','authenticated')::text, true);
  select count(*) into n from public.profiles where id=w_seph;
  if n<>0 then raise exception 'FAIL client read staff profile'; end if;
  insert into pc_results values ('client cannot read staff profile','refused');

  -- admin reset rule
  perform set_config('request.jwt.claims', json_build_object('sub',sam,'role','authenticated')::text, true);
  select public.can_reset_password_for(w_seph) into ok;
  if not ok then raise exception 'FAIL group owner cannot reset worker'; end if;
  select public.can_reset_password_for(paul) into ok;
  if not ok then raise exception 'FAIL group owner cannot reset co-founder'; end if;
  select public.can_reset_password_for(sam) into ok;
  if ok then raise exception 'FAIL self reset allowed'; end if;
  insert into pc_results values ('group owner reset rule','ok');
  -- Paul is read-only in Sephry: cannot reset a Sephry worker, can reset his own
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  select public.can_reset_password_for(w_seph) into ok;
  if ok then raise exception 'FAIL read-only co-founder can reset sephry worker'; end if;
  select public.can_reset_password_for(w_rizz) into ok;
  if not ok then raise exception 'FAIL company admin cannot reset own worker'; end if;
  select public.can_reset_password_for(sam) into ok;
  if ok then raise exception 'FAIL co-founder can reset group owner'; end if;
  insert into pc_results values ('read-only founder reset rule','ok');
  -- plain worker resets nobody
  perform set_config('request.jwt.claims', json_build_object('sub',w_seph,'role','authenticated')::text, true);
  select public.can_reset_password_for(sam) into ok;
  if ok then raise exception 'FAIL worker can reset'; end if;
  insert into pc_results values ('worker reset nobody','refused');

  -- reactions: worker reacts in own channel + DM; read-only Paul cannot in Sephry channel
  insert into public.chat_reactions (kind, message_id, user_id, emoji) values ('channel',msg,w_seph,'👍');
  insert into public.chat_reactions (kind, message_id, user_id, emoji) values ('dm',dm,w_seph,'❤️');
  insert into pc_results values ('worker reacts channel + dm','ok');
  begin insert into public.chat_reactions (kind, message_id, user_id, emoji) values ('channel',msg,w_seph,'🚀');
    raise exception 'FAIL bad emoji'; exception when check_violation then
    insert into pc_results values ('reaction emoji allowlist','refused'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  select count(*) into n from public.chat_reactions where message_id=msg;
  if n<>1 then raise exception 'FAIL paul cannot read sephry reactions'; end if;
  begin insert into public.chat_reactions (kind, message_id, user_id, emoji) values ('channel',msg,paul,'👍');
    raise exception 'FAIL read-only paul reacted in sephry'; exception when insufficient_privilege then
    insert into pc_results values ('read-only founder cannot react in other company','refused'); end;
  -- other-company worker cannot read/react to Sephry channel message
  perform set_config('request.jwt.claims', json_build_object('sub',w_rizz,'role','authenticated')::text, true);
  select count(*) into n from public.chat_reactions where message_id=msg;
  if n<>0 then raise exception 'FAIL other worker read reactions'; end if;
  begin insert into public.chat_reactions (kind, message_id, user_id, emoji) values ('channel',msg,w_rizz,'👍');
    raise exception 'FAIL other worker reacted'; exception when insufficient_privilege then
    insert into pc_results values ('other-company worker reactions','refused'); end;
  -- posting in other company channel still refused for read-only founder (Batch B guard)
  perform set_config('request.jwt.claims', json_build_object('sub',paul,'role','authenticated')::text, true);
  begin insert into public.messages (channel_id, author_id, body) values (chan, paul, 'paul in sephry');
    raise exception 'FAIL paul posted in sephry'; exception when insufficient_privilege then
    insert into pc_results values ('read-only founder cannot post in other company chat','refused'); end;
  reset role;
end $$;
select check_name, result from pc_results;
rollback;
