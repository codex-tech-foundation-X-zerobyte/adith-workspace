-- AI interview on the careers page. An application can no longer be sent straight from the website form:
-- the applicant is interviewed by the AI, the answers are scored, and the application is created ONLY when the score
-- reaches the pass mark (70 unless HQ changes it). The score comes from the Next.js server, which calls these functions with the
-- server-side key; browsers cannot call them, so nobody can write their own score. The database compares the score to
-- the pass mark itself, then makes the application and its reference in the same transaction.

create table public.careers_interviews (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,                                   -- sha256 of the secret the applicant's browser holds
  job_id uuid not null references public.job_openings(id) on delete cascade,
  details jsonb not null,                                     -- name, email, phone, link, note
  cv_path text,
  transcript jsonb not null default '[]'::jsonb,
  answers int not null default 0,
  status text not null default 'in_progress' check (status in ('in_progress','not_passed','submitted')),
  score int check (score between 0 and 100),
  breakdown jsonb,
  summary text check (char_length(summary) <= 2000),
  pass_score int,
  application_id uuid references public.job_applications(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.careers_interviews (((details ->> 'email')), created_at);
alter table public.careers_interviews enable row level security;
-- HR officers can read interviews for their company's openings (transcripts and scores, including people who did not reach the mark)
create policy ci_read on public.careers_interviews for select to authenticated
  using (exists (select 1 from public.job_openings j where j.id = job_id and public.hr_is_officer(j.company_id)));
revoke all on public.careers_interviews from anon;

-- the website can no longer insert applications directly: that would skip the interview
drop policy if exists apps_apply on public.job_applications;
revoke insert on public.job_applications from anon, authenticated;
update public.ai_settings set value = jsonb_set(jsonb_set(value, '{pass_score}', '70'), '{interview_questions}', '6') where key = 'recruitment';

create function public.careers_settings() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pass_score', coalesce((select (value ->> 'pass_score')::int from public.ai_settings where key = 'recruitment'), 70),
    'questions', coalesce((select (value ->> 'interview_questions')::int from public.ai_settings where key = 'recruitment'), 6));
$$;

create function public.careers_interview_start(p_job uuid, p_details jsonb, p_cv text, p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j record; id uuid; email text := lower(btrim(coalesce(p_details ->> 'email', '')));
begin
  select o.id, o.title, o.department, c.name as company into j from public.job_openings o join public.companies c on c.id = o.company_id where o.id = p_job and o.published;
  if not found then raise exception 'That role is no longer open.'; end if;
  if char_length(btrim(coalesce(p_details ->> 'name', ''))) < 2 or email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please check your name and email.'; end if;
  if (select count(*) from public.careers_interviews where details ->> 'email' = email and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'You have started the interview three times today. Please try again tomorrow.'; end if;
  if pg_column_size(p_details) > 12000 then raise exception 'Your details are too long.'; end if;
  insert into public.careers_interviews (token_hash, job_id, details, cv_path, pass_score)
  values (p_token_hash, p_job, jsonb_set(p_details, '{email}', to_jsonb(email)), p_cv, (public.careers_settings() ->> 'pass_score')::int) returning careers_interviews.id into id;
  return jsonb_build_object('id', id, 'title', j.title, 'department', j.department, 'company', j.company, 'settings', public.careers_settings());
end $$;

create function public.careers_interview_state(p_id uuid, p_token_hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  select i.*, o.title, o.department, c.name as company into r from public.careers_interviews i
    join public.job_openings o on o.id = i.job_id join public.companies c on c.id = o.company_id where i.id = p_id and i.token_hash = p_token_hash;
  if not found then raise exception 'This interview was not found.'; end if;
  return jsonb_build_object('status', r.status, 'title', r.title, 'department', r.department, 'company', r.company, 'details', r.details,
    'transcript', r.transcript, 'answers', r.answers, 'settings', public.careers_settings());
end $$;

create function public.careers_interview_add(p_id uuid, p_token_hash text, p_role text, p_text text) returns int
language plpgsql security definer set search_path = '' as $$
declare r public.careers_interviews%rowtype; max_q int := (public.careers_settings() ->> 'questions')::int;
begin
  select * into r from public.careers_interviews where id = p_id and token_hash = p_token_hash for update;
  if not found or r.status <> 'in_progress' then raise exception 'This interview is closed.'; end if;
  if p_role not in ('assistant','user') then raise exception 'Bad role.'; end if;
  if char_length(btrim(coalesce(p_text, ''))) = 0 or char_length(p_text) > 3000 then raise exception 'Answers must be between 1 and 3000 characters.'; end if;
  if p_role = 'user' and r.answers >= max_q then raise exception 'The interview is already complete.'; end if;
  if p_role = 'user' and coalesce(r.transcript -> -1 ->> 'role', '') <> 'assistant' then raise exception 'Wait for the next question.'; end if;
  update public.careers_interviews set transcript = transcript || jsonb_build_array(jsonb_build_object('role', p_role, 'text', btrim(p_text), 'at', now())),
    answers = answers + case when p_role = 'user' then 1 else 0 end, updated_at = now() where id = p_id;
  return r.answers + case when p_role = 'user' then 1 else 0 end;
end $$;

-- the only way an application is made from the website
create function public.careers_interview_finish(p_id uuid, p_token_hash text, p_score int, p_breakdown jsonb, p_summary text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.careers_interviews%rowtype; need int; max_q int := (public.careers_settings() ->> 'questions')::int; aid uuid; ref text; d jsonb;
begin
  select * into r from public.careers_interviews where id = p_id and token_hash = p_token_hash for update;
  if not found then raise exception 'This interview was not found.'; end if;
  if r.status <> 'in_progress' then raise exception 'This interview is already finished.'; end if;
  if r.answers < max_q then raise exception 'The interview is not finished yet.'; end if;
  if p_score is null or p_score not between 0 and 100 then raise exception 'Bad score.'; end if;
  need := coalesce(r.pass_score, 70); d := r.details;
  if p_score < need then
    update public.careers_interviews set status = 'not_passed', score = p_score, breakdown = p_breakdown, summary = left(p_summary, 2000), updated_at = now() where id = p_id;
    perform public.ai_log(null, null, 'careers_interview', 'ok', 'interview', p_id::text);
    return jsonb_build_object('passed', false, 'score', p_score, 'required', need);
  end if;
  begin
    insert into public.job_applications (job_id, name, email, phone, link, cover_note, cv_path, consent, source, profile, interview_summary, interview_id)
    values (r.job_id, left(d ->> 'name', 120), left(d ->> 'email', 200), nullif(left(d ->> 'phone', 40), ''), nullif(left(d ->> 'link', 300), ''), nullif(left(d ->> 'note', 4000), ''),
      r.cv_path, true, 'web', jsonb_build_object('interview', jsonb_build_object('score', p_score, 'required', need, 'breakdown', p_breakdown, 'transcript', r.transcript)), left(p_summary, 2000), r.id)
    returning id into aid;
  exception when others then
    raise exception 'The application could not be saved. Nothing was submitted; please try again.';
  end;
  select reference into ref from public.job_applications where id = aid and interview_id = r.id; -- read it back before telling anyone
  if ref is null then raise exception 'The application could not be verified. Nothing was submitted; please try again.'; end if;
  update public.careers_interviews set status = 'submitted', score = p_score, breakdown = p_breakdown, summary = left(p_summary, 2000), application_id = aid, updated_at = now() where id = p_id;
  perform public.ai_log(null, null, 'careers_interview', 'ok', 'job_application', aid::text);
  return jsonb_build_object('passed', true, 'score', p_score, 'required', need, 'reference', ref);
end $$;

revoke all on function public.careers_settings, public.careers_interview_start, public.careers_interview_state, public.careers_interview_add, public.careers_interview_finish from public, anon, authenticated;
grant execute on function public.careers_settings, public.careers_interview_start, public.careers_interview_state, public.careers_interview_add, public.careers_interview_finish to service_role;
