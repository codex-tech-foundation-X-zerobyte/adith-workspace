-- Careers interview, part 2: attempts, blocking, and variety.
--  * An applicant may try again, up to the allowed number of attempts (3 unless HQ changes it). HR can read every attempt.
--  * After the last failed attempt the applicant is blocked: their device, email and phone can no longer start an interview.
--    A block can be lifted by HR (an appeal), which starts the count again.
--  * The device is recognised by a security cookie. A matching network and browser signature (hashed, never stored raw) only
--    FLAGS an application for HR: shared Wi-Fi would otherwise lock out innocent people.
--  * The interview keeps a record of its random "variant" and of questions already used, so questions differ by applicant and attempt.

alter table public.careers_interviews drop constraint careers_interviews_status_check;
alter table public.careers_interviews add constraint careers_interviews_status_check check (status in ('in_progress','not_passed','submitted','abandoned'));
alter table public.careers_interviews
  add column device_id uuid, add column email_norm text, add column phone_norm text,
  add column attempt_no int not null default 1, add column variant jsonb not null default '{}'::jsonb, add column flag text;
update public.careers_interviews set email_norm = lower(details ->> 'email') where email_norm is null;
create index on public.careers_interviews (device_id); create index on public.careers_interviews (email_norm); create index on public.careers_interviews (phone_norm);

create table public.careers_devices (
  id uuid primary key, first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  ip_hash text, ua_hash text
);
alter table public.careers_devices enable row level security;       -- no policies: only the server's functions touch it
revoke all on public.careers_devices from anon, authenticated;

create table public.careers_blocklist (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,                                            -- the device, email and phone blocked together
  kind text not null check (kind in ('device','email','phone')),
  value text not null,
  reason text not null default 'Did not pass the interview in the allowed number of attempts',
  person text,                                                       -- the name given, so HR can recognise who was blocked
  created_at timestamptz not null default now(),
  lifted_at timestamptz, lifted_by uuid references auth.users(id) on delete set null
);
create index on public.careers_blocklist (kind, value) where lifted_at is null;
alter table public.careers_blocklist enable row level security;
create function public.i_am_hr() returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.hr_members h where h.user_id = auth.uid());
$$;
revoke all on function public.i_am_hr from public, anon; grant execute on function public.i_am_hr to authenticated;
create policy cb_read on public.careers_blocklist for select to authenticated using (public.i_am_hr());
revoke all on public.careers_blocklist from anon; revoke insert, update, delete on public.careers_blocklist from authenticated;

update public.ai_settings set value = jsonb_set(value, '{max_attempts}', '3') where key = 'recruitment';

create or replace function public.careers_settings() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pass_score', coalesce((select (value ->> 'pass_score')::int from public.ai_settings where key = 'recruitment'), 70),
    'questions', coalesce((select (value ->> 'interview_questions')::int from public.ai_settings where key = 'recruitment'), 6),
    'max_attempts', coalesce((select (value ->> 'max_attempts')::int from public.ai_settings where key = 'recruitment'), 3));
$$;

-- the same person written differently is still the same person
create function public.careers_norm_email(p text) returns text language sql immutable set search_path = '' as $$
  select case when split_part(lower(btrim(p)), '@', 2) in ('gmail.com','googlemail.com')
    then replace(split_part(split_part(lower(btrim(p)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(btrim(p)), '@', 1), '+', 1) || '@' || split_part(lower(btrim(p)), '@', 2) end;
$$;
create function public.careers_norm_phone(p text) returns text language sql immutable set search_path = '' as $$
  select case when char_length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 7 then right(regexp_replace(p, '\D', '', 'g'), 10) end;
$$;

create function public.careers_is_blocked(p_device uuid, p_email text, p_phone text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.careers_blocklist b where b.lifted_at is null and (
    (b.kind = 'device' and b.value = p_device::text) or (b.kind = 'email' and b.value = p_email) or (b.kind = 'phone' and p_phone is not null and b.value = p_phone)));
$$;

-- failed attempts for this person, counted from the last time a block was lifted
create function public.careers_failed_attempts(p_device uuid, p_email text, p_phone text) returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.careers_interviews i
  where i.status = 'not_passed' and (i.device_id = p_device or i.email_norm = p_email or (p_phone is not null and i.phone_norm = p_phone))
    and i.created_at > coalesce((select max(b.lifted_at) from public.careers_blocklist b where b.lifted_at is not null and
      ((b.kind = 'device' and b.value = p_device::text) or (b.kind = 'email' and b.value = p_email) or (b.kind = 'phone' and b.value = p_phone))), '-infinity');
$$;

create or replace function public.careers_interview_start(p_job uuid, p_details jsonb, p_cv text, p_token_hash text, p_device uuid, p_ip text, p_ua text, p_variant jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j record; iid uuid; em text := public.careers_norm_email(coalesce(p_details ->> 'email', '')); ph text := public.careers_norm_phone(p_details ->> 'phone');
        mx int := (public.careers_settings() ->> 'max_attempts')::int; failed int; flag text;
        gone constant text := 'You can no longer apply through the website. If you think this is a mistake, please contact the hiring team.';
begin
  select o.id, o.title, o.department, c.name as company into j from public.job_openings o join public.companies c on c.id = o.company_id where o.id = p_job and o.published;
  if not found then raise exception 'That role is no longer open.'; end if;
  if char_length(btrim(coalesce(p_details ->> 'name', ''))) < 2 or (p_details ->> 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please check your name and email.'; end if;
  if pg_column_size(p_details) > 12000 then raise exception 'Your details are too long.'; end if;
  if p_device is null then raise exception 'Please try again.'; end if;
  if public.careers_is_blocked(p_device, em, ph) then raise exception '%', gone; end if;
  failed := public.careers_failed_attempts(p_device, em, ph);
  if failed >= mx then raise exception '%', gone; end if;
  if exists (select 1 from public.job_applications a where a.job_id = p_job and public.careers_norm_email(a.email) = em) then raise exception 'You have already applied for this role.'; end if;
  if (select count(*) from public.careers_interviews i where (i.device_id = p_device or i.email_norm = em) and i.created_at > now() - interval '24 hours') >= 6 then
    raise exception 'You have started the interview too many times today. Please try again tomorrow.'; end if;
  -- an interview left open is closed, not counted as a failure
  update public.careers_interviews set status = 'abandoned', updated_at = now()
   where status = 'in_progress' and created_at < now() - interval '1 minute' and (device_id = p_device or email_norm = em);
  insert into public.careers_devices (id, ip_hash, ua_hash) values (p_device, p_ip, p_ua)
    on conflict (id) do update set last_seen = now(), ip_hash = excluded.ip_hash, ua_hash = excluded.ua_hash;
  -- same network and browser as a blocked device, but no cookie: allowed, flagged for HR
  if p_ip is not null and exists (select 1 from public.careers_devices d join public.careers_blocklist b on b.kind = 'device' and b.value = d.id::text and b.lifted_at is null
        where d.ip_hash = p_ip and d.ua_hash = p_ua and d.id <> p_device) then flag := 'Same network and browser as a blocked applicant. Check before accepting.'; end if;
  insert into public.careers_interviews (token_hash, job_id, details, cv_path, pass_score, device_id, email_norm, phone_norm, attempt_no, variant, flag)
  values (p_token_hash, p_job, jsonb_set(p_details, '{email}', to_jsonb(lower(btrim(p_details ->> 'email')))), p_cv, (public.careers_settings() ->> 'pass_score')::int,
          p_device, em, ph, failed + 1, coalesce(p_variant, '{}'::jsonb), flag) returning id into iid;
  return jsonb_build_object('id', iid, 'title', j.title, 'department', j.department, 'company', j.company, 'settings', public.careers_settings(),
                            'attempt', failed + 1, 'max_attempts', mx);
end $$;

create or replace function public.careers_interview_state(p_id uuid, p_token_hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record; avoid jsonb;
begin
  select i.*, o.title, o.department, c.name as company into r from public.careers_interviews i
    join public.job_openings o on o.id = i.job_id join public.companies c on c.id = o.company_id where i.id = p_id and i.token_hash = p_token_hash;
  if not found then raise exception 'This interview was not found.'; end if;
  -- questions already used on this person's earlier attempts, and on recent interviews for this role, so none is repeated
  select coalesce(jsonb_agg(q), '[]'::jsonb) into avoid from (
    select left(t ->> 'text', 160) as q from public.careers_interviews x, jsonb_array_elements(x.transcript) t
    where x.id <> r.id and t ->> 'role' = 'assistant' and (x.device_id = r.device_id or x.email_norm = r.email_norm or (r.phone_norm is not null and x.phone_norm = r.phone_norm) or (x.job_id = r.job_id and x.created_at > now() - interval '60 days'))
    order by x.created_at desc limit 40) z;
  return jsonb_build_object('status', r.status, 'title', r.title, 'department', r.department, 'company', r.company, 'details', r.details,
    'transcript', r.transcript, 'answers', r.answers, 'settings', public.careers_settings(), 'variant', r.variant, 'avoid', avoid, 'attempt', r.attempt_no);
end $$;

create or replace function public.careers_interview_finish(p_id uuid, p_token_hash text, p_score int, p_breakdown jsonb, p_summary text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.careers_interviews%rowtype; need int; max_q int := (public.careers_settings() ->> 'questions')::int; mx int := (public.careers_settings() ->> 'max_attempts')::int;
        aid uuid; ref text; d jsonb; failed int; blocked boolean := false; grp uuid;
begin
  select * into r from public.careers_interviews where id = p_id and token_hash = p_token_hash for update;
  if not found then raise exception 'This interview was not found.'; end if;
  if r.status <> 'in_progress' then raise exception 'This interview is already finished.'; end if;
  if r.answers < max_q then raise exception 'The interview is not finished yet.'; end if;
  if p_score is null or p_score not between 0 and 100 then raise exception 'Bad score.'; end if;
  need := coalesce(r.pass_score, 70); d := r.details;
  if p_score < need then
    update public.careers_interviews set status = 'not_passed', score = p_score, breakdown = p_breakdown, summary = left(p_summary, 2000), updated_at = now() where id = p_id;
    failed := public.careers_failed_attempts(r.device_id, r.email_norm, r.phone_norm);
    if failed >= mx then   -- the last attempt is used: block the device, the email and the phone together
      grp := gen_random_uuid(); blocked := true;
      insert into public.careers_blocklist (group_id, kind, value, person) values (grp, 'device', r.device_id::text, d ->> 'name'), (grp, 'email', r.email_norm, d ->> 'name');
      if r.phone_norm is not null then insert into public.careers_blocklist (group_id, kind, value, person) values (grp, 'phone', r.phone_norm, d ->> 'name'); end if;
    end if;
    perform public.ai_log(null, null, 'careers_interview', 'ok', 'interview', p_id::text);
    return jsonb_build_object('passed', false, 'score', p_score, 'required', need, 'attempt', r.attempt_no, 'max_attempts', mx, 'attempts_left', greatest(mx - failed, 0), 'blocked', blocked);
  end if;
  begin
    insert into public.job_applications (job_id, name, email, phone, link, cover_note, cv_path, consent, source, profile, interview_summary, interview_id)
    values (r.job_id, left(d ->> 'name', 120), left(d ->> 'email', 200), nullif(left(d ->> 'phone', 40), ''), nullif(left(d ->> 'link', 300), ''), nullif(left(d ->> 'note', 4000), ''),
      r.cv_path, true, 'web', jsonb_build_object('interview', jsonb_build_object('score', p_score, 'required', need, 'breakdown', p_breakdown, 'attempt', r.attempt_no, 'flag', r.flag, 'transcript', r.transcript)), left(p_summary, 2000), r.id)
    returning id into aid;
  exception when others then
    raise exception 'The application could not be saved. Nothing was submitted; please try again.';
  end;
  select reference into ref from public.job_applications where id = aid and interview_id = r.id; -- read it back before telling anyone
  if ref is null then raise exception 'The application could not be verified. Nothing was submitted; please try again.'; end if;
  update public.careers_interviews set status = 'submitted', score = p_score, breakdown = p_breakdown, summary = left(p_summary, 2000), application_id = aid, updated_at = now() where id = p_id;
  perform public.ai_log(null, null, 'careers_interview', 'ok', 'job_application', aid::text);
  return jsonb_build_object('passed', true, 'score', p_score, 'required', need, 'reference', ref, 'attempt', r.attempt_no);
end $$;

-- an appeal: HR lifts the block and the applicant's count starts again
create function public.careers_lift_block(p_group uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.i_am_hr() then raise exception 'Only HR officers can lift a block.'; end if;
  update public.careers_blocklist set lifted_at = now(), lifted_by = auth.uid() where group_id = p_group and lifted_at is null;
  if not found then raise exception 'That block was already lifted.'; end if;
  perform public.log_event('careers.block.lifted', 'careers_block', p_group::text, null, '{}');
end $$;

revoke all on function public.careers_norm_email, public.careers_norm_phone, public.careers_is_blocked, public.careers_failed_attempts from public, anon, authenticated;
revoke all on function public.careers_lift_block from public, anon; grant execute on function public.careers_lift_block to authenticated;
revoke all on function public.careers_interview_start(uuid, jsonb, text, text) from service_role;
drop function if exists public.careers_interview_start(uuid, jsonb, text, text);
revoke all on function public.careers_settings, public.careers_interview_start, public.careers_interview_state, public.careers_interview_finish from public, anon, authenticated;
grant execute on function public.careers_settings, public.careers_interview_start, public.careers_interview_state, public.careers_interview_finish to service_role;
