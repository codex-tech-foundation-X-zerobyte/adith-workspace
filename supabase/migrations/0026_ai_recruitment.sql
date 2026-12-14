-- AI operations layer, first module: recruitment.
-- The AI never touches tables. It calls these functions through MCP with a personal token, and each one:
--   1. identifies the token owner, 2. checks the tool is switched on, the autonomy level allows it and the owner's role may use it,
--   3. validates the input, 4. does the work, 5. reads the result back, 6. writes an audit row.
-- Application references (ADITH-APP-2026001, 2026002, ...) are made by the database in the same transaction that stores the
-- application, so a failed save leaves no number behind and two applicants can never share one.

-- ---------- application references ----------
create table public.application_counters (year int primary key, last_serial int not null default 0);
alter table public.application_counters enable row level security; -- no policies: only the functions below touch it

create function public.next_application_reference(p_year int) returns text language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  -- the row lock taken by this upsert makes concurrent callers queue, so serial numbers are unique and in order
  insert into public.application_counters as c (year, last_serial) values (p_year, 1)
  on conflict (year) do update set last_serial = c.last_serial + 1 returning c.last_serial into n;
  return 'ADITH-APP-' || p_year::text || lpad(n::text, 3, '0');
end $$;
revoke all on function public.next_application_reference from public, anon, authenticated;

alter table public.job_applications
  add column reference text unique,
  add column source text not null default 'web' check (source in ('web','whatsapp','workspace','email','other')),
  add column profile jsonb not null default '{}'::jsonb,
  add column interview_summary text check (char_length(interview_summary) <= 4000),
  add column interview_id uuid;

-- existing applications get their reference in the order they arrived
do $$ declare r record; begin
  for r in select id, created_at from public.job_applications order by created_at, id loop
    update public.job_applications set reference = public.next_application_reference(extract(year from r.created_at)::int) where id = r.id;
  end loop;
end $$;
alter table public.job_applications alter column reference set not null;

create function public.job_applications_set_reference() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.reference := public.next_application_reference(extract(year from new.created_at)::int); -- never taken from the caller
  return new;
end $$;
create trigger job_applications_ref before insert on public.job_applications for each row execute function public.job_applications_set_reference();

-- an applicant on the website gets the reference only after the row is really there, and only with the email they applied with
create function public.application_reference(p_id uuid, p_email text) returns text language sql stable security definer set search_path = '' as $$
  select a.reference from public.job_applications a where a.id = p_id and lower(a.email) = lower(btrim(p_email));
$$;
revoke all on function public.application_reference from public;
grant execute on function public.application_reference to anon, authenticated, service_role;

-- ---------- settings the administrators control ----------
create table public.ai_settings (
  key text primary key check (key in ('autonomy_level','tools','recruitment','confirm_required')),
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.ai_settings enable row level security;
create policy ais_read on public.ai_settings for select to authenticated using (public.is_hq());

insert into public.ai_settings (key, value) values
  ('autonomy_level', '3'),
  ('confirm_required', '["accepted","rejected"]'),
  ('recruitment', '{"required_fields":["full_name","email","phone","country","motivation"],"extra_required":{}}'),
  ('tools', '{
    "recruitment_config":        {"enabled":true,"kind":"read",    "roles":["staff","hr","hq"]},
    "list_applications":         {"enabled":true,"kind":"read",    "roles":["hr","hq"]},
    "get_application":           {"enabled":true,"kind":"read",    "roles":["hr","hq"]},
    "check_application_status":  {"enabled":true,"kind":"read",    "roles":["staff","hr","hq"]},
    "save_interview":            {"enabled":true,"kind":"prepare", "roles":["staff","hr","hq"]},
    "submit_application":        {"enabled":true,"kind":"execute", "roles":["staff","hr","hq"]},
    "update_application_status": {"enabled":true,"kind":"execute", "roles":["hr","hq"]},
    "update_recruitment_config": {"enabled":true,"kind":"execute", "roles":["hq"]}
  }');

create function public.ai_set_setting(p_key text, p_value jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_hq() then raise exception 'Only HQ can change the AI settings.'; end if;
  if p_key = 'autonomy_level' and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not in (1,2,3,4)) then raise exception 'Autonomy level must be 1, 2, 3 or 4.'; end if;
  insert into public.ai_settings (key, value, updated_by, updated_at) values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = auth.uid(), updated_at = now();
  perform public.log_event('ai.setting.changed', 'ai_setting', p_key, null, '{}');
end $$;
revoke all on function public.ai_set_setting from public, anon;
grant execute on function public.ai_set_setting to authenticated;

-- ---------- audit of everything the AI does ----------
create table public.ai_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,   -- the person whose token was used
  token_id uuid references public.api_tokens(id) on delete set null,
  agent text not null default 'mcp',
  tool text not null,
  target_type text, target_id text,
  company_id uuid references public.companies(id) on delete set null,
  result text not null check (result in ('ok','error','denied','needs_confirmation')),
  approval text check (approval in ('not_required','pending','confirmed')),
  created_at timestamptz not null default now()
);
create index on public.ai_audit_log (created_at desc);
alter table public.ai_audit_log enable row level security;
create policy aal_read on public.ai_audit_log for select to authenticated using (public.is_hq());

create function public.ai_log(p_uid uuid, p_token uuid, p_tool text, p_result text, p_ttype text default null, p_tid text default null, p_company uuid default null, p_approval text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.ai_audit_log (actor_id, token_id, tool, result, target_type, target_id, company_id, approval)
  values (p_uid, p_token, left(p_tool, 60), p_result, p_ttype, p_tid, p_company, p_approval);
$$;
revoke all on function public.ai_log from public, anon, authenticated;

-- the endpoint records every tool call (including refusals) here; it stores no content, only who, which tool and the outcome
create function public.mcp_audit(p_hash text, p_tool text, p_result text) returns void language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  if p_result not in ('ok','error','denied','needs_confirmation') then raise exception 'bad result'; end if;
  perform public.ai_log(a.o_uid, a.o_token, p_tool, p_result);
end $$;

-- ---------- who may use which tool ----------
create function public.ai_is_hr(p_uid uuid, p_company uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = p_uid and m.company_id is null and m.role in ('group_owner','group_admin'))
      or exists (select 1 from public.hr_members h where h.user_id = p_uid and (h.company_id is null or h.company_id = p_company));
$$;
revoke all on function public.ai_is_hr from public, anon, authenticated;

create function public.ai_authorize(p_uid uuid, p_tool text) returns void language plpgsql security definer set search_path = '' as $$
declare t jsonb; lvl int; kind text; roles text[];
begin
  select value -> p_tool into t from public.ai_settings where key = 'tools';
  if t is null or coalesce((t ->> 'enabled')::boolean, false) is not true then raise exception 'This tool is turned off by an administrator.'; end if;
  select coalesce((value #>> '{}')::int, 3) into lvl from public.ai_settings where key = 'autonomy_level';
  kind := t ->> 'kind';
  if kind = 'prepare' and lvl < 2 then raise exception 'The AI is set to answer questions only, so it cannot prepare records.'; end if;
  if kind = 'execute' and lvl < 3 then raise exception 'AI actions that change records are switched off by the autonomy level.'; end if;
  roles := array(select jsonb_array_elements_text(t -> 'roles'));
  if not (array['staff'] || case when exists (select 1 from public.memberships m where m.user_id = p_uid and m.company_id is null and m.role in ('group_owner','group_admin')) then array['hq','hr'] else '{}'::text[] end
              || case when exists (select 1 from public.hr_members h where h.user_id = p_uid) then array['hr'] else '{}'::text[] end) && roles then
    raise exception 'Your role is not allowed to use this tool.'; end if;
end $$;
revoke all on function public.ai_authorize from public, anon, authenticated;

-- fields still missing for a role, from the current settings
create function public.ai_missing_fields(p_collected jsonb, p_title text) returns text[] language plpgsql stable security definer set search_path = '' as $$
declare cfg jsonb; need text[]; k text; f text; miss text[] := '{}';
begin
  select value into cfg from public.ai_settings where key = 'recruitment';
  need := array(select jsonb_array_elements_text(coalesce(cfg -> 'required_fields', '[]'::jsonb)));
  for k in select jsonb_object_keys(coalesce(cfg -> 'extra_required', '{}'::jsonb)) loop
    if lower(coalesce(p_title, '')) like '%' || lower(k) || '%' then
      need := need || array(select jsonb_array_elements_text(cfg -> 'extra_required' -> k));
    end if;
  end loop;
  foreach f in array need loop
    if coalesce(btrim(p_collected ->> f), '') = '' and not (f = any (miss)) then miss := miss || f; end if;
  end loop;
  return miss;
end $$;
revoke all on function public.ai_missing_fields from public, anon, authenticated;

-- ---------- interviews (drafts) ----------
create table public.recruitment_interviews (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('whatsapp','workspace','email','other')),
  contact text not null check (char_length(contact) between 3 and 120),
  job_id uuid references public.job_openings(id) on delete set null,
  status text not null default 'in_progress' check (status in ('in_progress','interview_completed','submitted')),
  collected jsonb not null default '{}'::jsonb check (pg_column_size(collected) <= 20000),
  summary text check (char_length(summary) <= 4000),
  application_id uuid references public.job_applications(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index recruitment_interviews_live on public.recruitment_interviews (channel, contact, job_id) nulls not distinct where status <> 'submitted';
alter table public.recruitment_interviews enable row level security;
create policy rint_read on public.recruitment_interviews for select to authenticated
  using (public.is_hq() or exists (select 1 from public.job_openings j where j.id = job_id and public.hr_is_officer(j.company_id)));

-- ---------- tools ----------
create function public.mcp_recruitment_config(p_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'recruitment_config');
  return jsonb_build_object(
    'recruitment', (select value from public.ai_settings where key = 'recruitment'),
    'autonomy_level', (select value from public.ai_settings where key = 'autonomy_level'),
    'needs_confirmation_for_status', (select value from public.ai_settings where key = 'confirm_required'),
    'openings', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'company', c.name, 'title', j.title, 'department', j.department, 'location', j.location) order by c.name, j.title)
       from public.job_openings j join public.companies c on c.id = j.company_id where j.published), '[]'::jsonb));
end $$;

create function public.mcp_list_applications(p_hash text, p_status text default null, p_days int default null, p_company text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'list_applications');
  return coalesce((select jsonb_agg(x order by x ->> 'submitted_at' desc) from (
    select jsonb_build_object('reference', ap.reference, 'name', ap.name, 'role', j.title, 'company', c.name, 'status', ap.stage, 'source', ap.source, 'submitted_at', ap.created_at) x
    from public.job_applications ap join public.job_openings j on j.id = ap.job_id join public.companies c on c.id = j.company_id
    where public.ai_is_hr(a.o_uid, j.company_id) and c.id in (select public.mcp_companies(a.o_uid, a.o_restrict, p_company))
      and (p_status is null or ap.stage = p_status) and (p_days is null or ap.created_at >= now() - make_interval(days => least(greatest(p_days, 1), 366)))
    order by ap.created_at desc limit 100) q), '[]'::jsonb);
end $$;

create function public.mcp_get_application(p_hash text, p_reference text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; r record;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'get_application');
  select ap.*, j.title as role_title, j.company_id as cid, c.name as company_name into r
  from public.job_applications ap join public.job_openings j on j.id = ap.job_id join public.companies c on c.id = j.company_id
  where ap.reference = upper(btrim(p_reference)) and public.ai_is_hr(a.o_uid, j.company_id) and j.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict));
  if not found then raise exception 'Application not found.'; end if;
  perform public.ai_log(a.o_uid, a.o_token, 'get_application', 'ok', 'job_application', r.id::text, r.cid);
  return jsonb_build_object('reference', r.reference, 'name', r.name, 'email', r.email, 'phone', r.phone, 'link', r.link, 'role', r.role_title, 'company', r.company_name,
    'status', r.stage, 'source', r.source, 'submitted_at', r.created_at, 'motivation', r.cover_note, 'details', r.profile, 'interview_summary', r.interview_summary);
end $$;

-- an applicant asking "where is my application?" gets the status only when the contact matches what they applied with
create function public.mcp_check_application_status(p_hash text, p_reference text, p_contact text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; r record; digits text := regexp_replace(coalesce(p_contact, ''), '\D', '', 'g');
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'check_application_status');
  select ap.reference, ap.stage, ap.created_at, j.title, c.name as company into r
  from public.job_applications ap join public.job_openings j on j.id = ap.job_id join public.companies c on c.id = j.company_id
  where ap.reference = upper(btrim(p_reference))
    and (lower(ap.email) = lower(btrim(p_contact)) or (char_length(digits) >= 7 and regexp_replace(coalesce(ap.phone, ''), '\D', '', 'g') = digits));
  if not found then raise exception 'Application not found. Check the reference and the email or phone used to apply.'; end if;
  return jsonb_build_object('reference', r.reference, 'status', r.stage, 'role', r.title, 'company', r.company, 'submitted_at', r.created_at);
end $$;

create function public.mcp_save_interview(p_hash text, p_channel text, p_contact text, p_job uuid, p_fields jsonb, p_summary text default null, p_completed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; iv public.recruitment_interviews%rowtype; title text; cid uuid;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'save_interview');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  if p_channel not in ('whatsapp','workspace','email','other') then raise exception 'Unknown channel.'; end if;
  if char_length(btrim(coalesce(p_contact, ''))) not between 3 and 120 then raise exception 'Contact must be 3 to 120 characters.'; end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' or pg_column_size(p_fields) > 20000 then raise exception 'Interview fields must be an object under 20 KB.'; end if;
  if p_job is not null then
    select j.title, j.company_id into title, cid from public.job_openings j where j.id = p_job and j.published;
    if not found then raise exception 'That opening is not published.'; end if;
  end if;
  select * into iv from public.recruitment_interviews where channel = p_channel and contact = btrim(p_contact) and job_id is not distinct from p_job and status <> 'submitted' for update;
  if found then
    update public.recruitment_interviews set collected = collected || p_fields, summary = coalesce(left(p_summary, 4000), summary),
      status = case when p_completed then 'interview_completed' else status end, updated_at = now() where id = iv.id returning * into iv;
  else
    insert into public.recruitment_interviews (channel, contact, job_id, collected, summary, status, created_by)
    values (p_channel, btrim(p_contact), p_job, p_fields, left(p_summary, 4000), case when p_completed then 'interview_completed' else 'in_progress' end, a.o_uid) returning * into iv;
  end if;
  perform public.ai_log(a.o_uid, a.o_token, 'save_interview', 'ok', 'interview', iv.id::text, cid);
  return jsonb_build_object('interview_id', iv.id, 'status', iv.status, 'collected', iv.collected, 'missing_required', to_jsonb(public.ai_missing_fields(iv.collected, title)), 'submitted', false);
end $$;

create function public.mcp_submit_application(p_hash text, p_interview uuid, p_applicant_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; iv public.recruitment_interviews%rowtype; j public.job_openings%rowtype; miss text[]; new_id uuid; ref text; c jsonb;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'submit_application');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  select * into iv from public.recruitment_interviews where id = p_interview for update;
  if not found or not (iv.created_by = a.o_uid or public.ai_is_hr(a.o_uid, null)) then raise exception 'Interview not found.'; end if;
  if iv.status = 'submitted' then -- already stored: return the existing reference instead of making a second application
    select reference into ref from public.job_applications where id = iv.application_id;
    return jsonb_build_object('submitted', true, 'reference', ref, 'verified', ref is not null, 'note', 'This application was already submitted.');
  end if;
  if p_applicant_consent is not true then raise exception 'The applicant must agree to the application being stored before it is submitted.'; end if;
  select * into j from public.job_openings where id = iv.job_id and published;
  if not found then raise exception 'Choose a published opening before submitting.'; end if;
  miss := public.ai_missing_fields(iv.collected, j.title);
  if array_length(miss, 1) > 0 then raise exception 'The application is missing: %. It stays a draft.', array_to_string(miss, ', '); end if;
  c := iv.collected;
  begin
    insert into public.job_applications (job_id, name, email, phone, link, cover_note, consent, source, profile, interview_summary, interview_id)
    values (j.id, left(btrim(c ->> 'full_name'), 120), left(btrim(c ->> 'email'), 200), nullif(left(btrim(coalesce(c ->> 'phone', iv.contact)), 40), ''),
      nullif(left(coalesce(nullif(btrim(c ->> 'portfolio'), ''), nullif(btrim(c ->> 'github'), ''), nullif(btrim(c ->> 'linkedin'), '')), 300), ''),
      nullif(left(btrim(c ->> 'motivation'), 4000), ''), true, case when iv.channel in ('whatsapp','workspace','email') then iv.channel else 'other' end, c, iv.summary, iv.id)
    returning id, reference into new_id, ref;
  exception when others then
    raise exception 'The application could not be stored, so it stays a draft. Check the details (for example the email address) and try again.';
  end;
  -- read it back before saying anything about it
  select reference into ref from public.job_applications where id = new_id and interview_id = iv.id;
  if ref is null then raise exception 'The application could not be verified, so it stays a draft.'; end if;
  update public.recruitment_interviews set status = 'submitted', application_id = new_id, updated_at = now() where id = iv.id;
  perform public.ai_log(a.o_uid, a.o_token, 'submit_application', 'ok', 'job_application', new_id::text, j.company_id);
  return jsonb_build_object('submitted', true, 'reference', ref, 'verified', true, 'role', j.title, 'status', 'submitted');
end $$;

create function public.mcp_update_application_status(p_hash text, p_reference text, p_status text, p_confirmed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; r record; need boolean;
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'update_application_status');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  if p_status not in ('submitted','under_review','shortlisted','interview_scheduled','accepted','rejected','withdrawn') then
    raise exception 'Status must be one of: submitted, under_review, shortlisted, interview_scheduled, accepted, rejected, withdrawn.'; end if;
  select ap.id, ap.stage, ap.reference, j.company_id as cid into r from public.job_applications ap join public.job_openings j on j.id = ap.job_id
  where ap.reference = upper(btrim(p_reference)) and public.ai_is_hr(a.o_uid, j.company_id) and j.company_id in (select public.mcp_companies(a.o_uid, a.o_restrict)) for update of ap;
  if not found then raise exception 'Application not found.'; end if;
  need := exists (select 1 from public.ai_settings s where s.key = 'confirm_required' and s.value ? p_status);
  if need and p_confirmed is not true then
    perform public.ai_log(a.o_uid, a.o_token, 'update_application_status', 'needs_confirmation', 'job_application', r.id::text, r.cid, 'pending');
    return jsonb_build_object('changed', false, 'needs_confirmation', true, 'reference', r.reference, 'current_status', r.stage, 'requested_status', p_status,
      'message', 'Setting this status needs a person to confirm it. Ask the user to confirm, then call again with confirmed=true.');
  end if;
  update public.job_applications set stage = p_status, stage_changed_at = now(), stage_changed_by = a.o_uid where id = r.id;
  perform public.ai_log(a.o_uid, a.o_token, 'update_application_status', 'ok', 'job_application', r.id::text, r.cid, case when need then 'confirmed' else 'not_required' end);
  return jsonb_build_object('changed', true, 'reference', r.reference, 'status', (select stage from public.job_applications where id = r.id));
end $$;

create function public.mcp_update_recruitment_config(p_hash text, p_keyword text, p_field text, p_required boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; cfg jsonb; cur jsonb; kw text := lower(btrim(coalesce(p_keyword, '')));
begin
  select * into a from public.mcp_auth(p_hash);
  perform public.ai_authorize(a.o_uid, 'update_recruitment_config');
  if a.o_scope <> 'read_write' then raise exception 'This token is read-only.'; end if;
  if kw !~ '^[a-z0-9][a-z0-9 -]{1,29}$' then raise exception 'The role keyword must be 2 to 30 letters, numbers, spaces or hyphens, for example "developer".'; end if;
  if p_field not in ('full_name','email','phone','country','state','city','age','education','skills','experience','portfolio','github','linkedin','availability','motivation') then
    raise exception 'Unknown field. Use one of: full_name, email, phone, country, state, city, age, education, skills, experience, portfolio, github, linkedin, availability, motivation.'; end if;
  select value into cfg from public.ai_settings where key = 'recruitment';
  cur := coalesce(cfg -> 'extra_required' -> kw, '[]'::jsonb) - p_field; -- remove first so the field appears once
  if p_required then cur := cur || to_jsonb(p_field); end if;
  cfg := jsonb_set(cfg, '{extra_required}', case when jsonb_array_length(cur) = 0 then (coalesce(cfg -> 'extra_required', '{}'::jsonb) - kw) else coalesce(cfg -> 'extra_required', '{}'::jsonb) || jsonb_build_object(kw, cur) end);
  update public.ai_settings set value = cfg, updated_by = a.o_uid, updated_at = now() where key = 'recruitment';
  perform public.ai_log(a.o_uid, a.o_token, 'update_recruitment_config', 'ok', 'ai_setting', 'recruitment');
  return jsonb_build_object('updated', true, 'extra_required', (select value -> 'extra_required' from public.ai_settings where key = 'recruitment'));
end $$;

revoke all on function public.mcp_audit, public.mcp_recruitment_config, public.mcp_list_applications, public.mcp_get_application, public.mcp_check_application_status,
  public.mcp_save_interview, public.mcp_submit_application, public.mcp_update_application_status, public.mcp_update_recruitment_config from public;
grant execute on function public.mcp_audit, public.mcp_recruitment_config, public.mcp_list_applications, public.mcp_get_application, public.mcp_check_application_status,
  public.mcp_save_interview, public.mcp_submit_application, public.mcp_update_application_status, public.mcp_update_recruitment_config to anon, authenticated, service_role;
