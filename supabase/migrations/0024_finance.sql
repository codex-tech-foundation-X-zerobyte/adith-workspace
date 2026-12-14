-- Finance: expense requests that move through reviews to payment and reconciliation, budgets, intercompany allocation and renewals.
-- Amounts are whole minor units (for example kobo or cents) in one group currency. The rules live in the database, not in the screens:
--   * nobody reviews their own request; an approval only counts for the version that was reviewed
--   * approving is not paying: a finance manager records the payment (with a unique reference), a different finance person reconciles it
--   * after approval the request cannot be edited; budgets warn, they do not block

create table public.finance_settings (
  id int primary key default 1 check (id = 1),
  currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$')
);
insert into public.finance_settings default values;

create table public.finance_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade, -- null = the whole group
  role text not null check (role in ('manager','officer')),
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, company_id)
);

create function public.fin_is_manager(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.finance_members f where f.user_id = auth.uid() and f.role = 'manager' and (f.company_id is null or f.company_id = cid));
$$;
create function public.fin_is_finance(cid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_hq() or exists (select 1 from public.finance_members f where f.user_id = auth.uid() and (f.company_id is null or f.company_id = cid));
$$;

create table public.finance_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  requester_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 3 and 120),
  details text not null default '' check (char_length(details) <= 2000),
  vendor text check (char_length(vendor) <= 120),
  category text not null default 'general' check (category ~ '^[a-z0-9 _-]{2,40}$'),
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  needed_by date,
  status text not null default 'pending_finance' check (status in ('pending_finance','pending_department','pending_final','approved','paid','reconciled','rejected','returned','cancelled')),
  version int not null default 1,
  paid_amount bigint check (paid_amount > 0 and paid_amount < 1000000000000),
  payment_ref text check (char_length(payment_ref) between 4 and 80),
  paid_by uuid references auth.users(id) on delete restrict,
  paid_at timestamptz,
  reconciled_by uuid references auth.users(id) on delete restrict,
  reconciled_at timestamptz,
  variance_note text check (char_length(variance_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index finance_payment_ref on public.finance_requests (lower(payment_ref)) where payment_ref is not null;
create index finance_requests_company on public.finance_requests (company_id, status);

create table public.finance_reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.finance_requests(id) on delete cascade,
  version int not null,
  step text not null check (step in ('finance','department','final')),
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected','returned')),
  note text check (char_length(note) <= 1000),
  covering boolean not null default false, -- true when HQ reviewed a department step for someone else
  created_at timestamptz not null default now()
);

create table public.finance_budgets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  category text check (category ~ '^[a-z0-9 _-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  period text not null check (period in ('month','quarter','year')),
  starts_on date not null,
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.finance_allocations (
  id uuid primary key default gen_random_uuid(),
  from_company uuid not null references public.companies(id) on delete cascade,
  to_company uuid not null references public.companies(id) on delete cascade,
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  period_label text not null default to_char(now(), 'YYYY-MM'),
  note text check (char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_company <> to_company)
);
create table public.finance_renewals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  frequency text not null check (frequency in ('monthly','quarterly','yearly')),
  next_due date not null,
  critical boolean not null default false,
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.finance_change_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null, row_id uuid, action text not null, actor uuid, at timestamptz not null default now(), summary jsonb not null default '{}'
);

create function public.fin_log() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.finance_change_log (table_name, row_id, action, actor, summary) values (tg_table_name, (r->>'id')::uuid, lower(tg_op), auth.uid(), r - 'created_at');
  return coalesce(new, old);
end $$;
create trigger fin_log_budgets after insert or update or delete on public.finance_budgets for each row execute function public.fin_log();
create trigger fin_log_alloc after insert or update or delete on public.finance_allocations for each row execute function public.fin_log();
create trigger fin_log_renew after insert or update or delete on public.finance_renewals for each row execute function public.fin_log();
create trigger fin_log_members after insert or update or delete on public.finance_members for each row execute function public.fin_log();

alter table public.finance_settings enable row level security;
alter table public.finance_members enable row level security;
alter table public.finance_requests enable row level security;
alter table public.finance_reviews enable row level security;
alter table public.finance_budgets enable row level security;
alter table public.finance_allocations enable row level security;
alter table public.finance_renewals enable row level security;
alter table public.finance_change_log enable row level security;

create policy fs_read on public.finance_settings for select to authenticated using (true);
create policy fs_write on public.finance_settings for update to authenticated using (public.is_hq()) with check (public.is_hq());
create policy fm_read on public.finance_members for select to authenticated using (user_id = auth.uid() or public.fin_is_finance(company_id));
create policy fm_write on public.finance_members for all to authenticated using (public.is_hq()) with check (public.is_hq());
-- requests and reviews are changed only by the functions below
create policy fr_read on public.finance_requests for select to authenticated using (
  requester_id = auth.uid() or public.fin_is_finance(company_id) or public.is_company_admin(company_id)
  or (department_id is not null and exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = finance_requests.company_id and m.role = 'manager' and m.department_id = finance_requests.department_id)));
create policy frv_read on public.finance_reviews for select to authenticated using (exists (select 1 from public.finance_requests r where r.id = request_id));
create policy fb_read on public.finance_budgets for select to authenticated using (public.fin_is_finance(company_id) or public.is_company_admin(company_id));
create policy fb_write on public.finance_budgets for all to authenticated using (public.fin_is_manager(company_id)) with check (public.fin_is_manager(company_id));
create policy fa_read on public.finance_allocations for select to authenticated using (public.fin_is_finance(from_company) or public.fin_is_finance(to_company) or public.is_company_admin(from_company) or public.is_company_admin(to_company));
create policy fa_write on public.finance_allocations for all to authenticated using (public.fin_is_manager(from_company)) with check (public.fin_is_manager(from_company));
create policy fn_read on public.finance_renewals for select to authenticated using (public.fin_is_finance(company_id) or public.is_company_admin(company_id));
create policy fn_write on public.finance_renewals for all to authenticated using (public.fin_is_manager(company_id) or public.is_company_admin(company_id)) with check (public.fin_is_manager(company_id) or public.is_company_admin(company_id));
create policy fcl_read on public.finance_change_log for select to authenticated using (public.is_hq());
revoke all on public.finance_settings, public.finance_members, public.finance_requests, public.finance_reviews, public.finance_budgets, public.finance_allocations, public.finance_renewals, public.finance_change_log from anon;
revoke insert, update, delete on public.finance_requests, public.finance_reviews, public.finance_change_log from authenticated;
revoke insert, delete on public.finance_settings from authenticated;

-- budget against spend, per budget: money waiting, approved but unpaid, paid, and reconciled
create function public.fin_budget_status(p_company uuid default null) returns table (budget_id uuid, pending bigint, approved bigint, paid bigint, reconciled bigint)
language sql stable security invoker set search_path = '' as $$
  select b.id,
    coalesce(sum(r.amount) filter (where r.status in ('pending_finance','pending_department','pending_final')), 0)::bigint,
    coalesce(sum(r.amount) filter (where r.status = 'approved'), 0)::bigint,
    coalesce(sum(coalesce(r.paid_amount, r.amount)) filter (where r.status = 'paid'), 0)::bigint,
    coalesce(sum(coalesce(r.paid_amount, r.amount)) filter (where r.status = 'reconciled'), 0)::bigint
  from public.finance_budgets b
  left join public.finance_requests r on r.company_id = b.company_id
    and (b.department_id is null or r.department_id = b.department_id)
    and (b.category is null or r.category = b.category)
    and coalesce(r.needed_by, r.created_at::date) >= b.starts_on
    and coalesce(r.needed_by, r.created_at::date)::timestamp < b.starts_on::timestamp + case b.period when 'month' then interval '1 month' when 'quarter' then interval '3 months' else interval '1 year' end
  where not b.archived and (p_company is null or b.company_id = p_company)
  group by b.id;
$$;

create function public.fin_submit(p_company uuid, p_department uuid, p_title text, p_details text, p_amount bigint, p_category text, p_vendor text, p_needed_by date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not (public.is_hq() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = p_company and m.role not in ('client','vendor'))) then raise exception 'You cannot make requests for this company.'; end if;
  if p_department is not null and not exists (select 1 from public.departments d where d.id = p_department and d.company_id = p_company) then raise exception 'That department is not in this company.'; end if;
  insert into public.finance_requests (company_id, department_id, requester_id, title, details, amount, category, vendor, needed_by)
  values (p_company, p_department, auth.uid(), trim(p_title), coalesce(trim(p_details), ''), p_amount, coalesce(nullif(lower(trim(p_category)), ''), 'general'), nullif(trim(p_vendor), ''), p_needed_by) returning id into rid;
  perform public.log_event('finance.request.submitted', 'finance_request', rid::text, p_company, jsonb_build_object('amount', p_amount));
  return rid;
end $$;

-- the requester changes a request that has not been approved; it goes back to the first review as a new version
create function public.fin_edit(p_id uuid, p_title text, p_details text, p_amount bigint, p_category text, p_vendor text, p_needed_by date) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found or r.requester_id <> auth.uid() then raise exception 'You can only change your own requests.'; end if;
  if r.status not in ('pending_finance','pending_department','pending_final','returned') then raise exception 'This request can no longer be changed.'; end if;
  update public.finance_requests set title = trim(p_title), details = coalesce(trim(p_details), ''), amount = p_amount, category = coalesce(nullif(lower(trim(p_category)), ''), 'general'),
    vendor = nullif(trim(p_vendor), ''), needed_by = p_needed_by, version = version + 1, status = 'pending_finance', updated_at = now() where id = p_id;
  perform public.log_event('finance.request.edited', 'finance_request', p_id::text, r.company_id, jsonb_build_object('version', r.version + 1));
end $$;

create function public.fin_cancel(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found or r.requester_id <> auth.uid() then raise exception 'You can only cancel your own requests.'; end if;
  if r.status not in ('pending_finance','pending_department','pending_final','returned') then raise exception 'This request can no longer be cancelled.'; end if;
  update public.finance_requests set status = 'cancelled', updated_at = now() where id = p_id;
  perform public.log_event('finance.request.cancelled', 'finance_request', p_id::text, r.company_id, '{}');
end $$;

-- steps: finance, then the requester's department admin, then the main admin (HQ). Returns the new status.
create function public.fin_review(p_id uuid, p_version int, p_step text, p_decision text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype; ok boolean := false; cover boolean := false; nxt text;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.version <> p_version then raise exception 'This request changed since you opened it. Reload and review it again.'; end if;
  if r.requester_id = auth.uid() then raise exception 'You cannot review your own request.'; end if;
  if p_decision not in ('approved','rejected','returned') then raise exception 'Choose approve, return or reject.'; end if;
  if p_decision <> 'approved' and char_length(coalesce(trim(p_note), '')) < 5 then raise exception 'Give a short reason when you return or reject a request.'; end if;
  if (p_step = 'finance' and r.status <> 'pending_finance') or (p_step = 'department' and r.status <> 'pending_department') or (p_step = 'final' and r.status <> 'pending_final') or p_step not in ('finance','department','final') then
    raise exception 'This request is not waiting for that review.'; end if;
  if p_step = 'finance' then ok := public.fin_is_finance(r.company_id);
  elsif p_step = 'department' then
    ok := exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.company_id = r.company_id and (m.role = 'company_admin' or (m.role = 'manager' and r.department_id is not null and m.department_id = r.department_id)));
    if not ok and public.is_hq() then ok := true; cover := true; end if;
  else ok := public.is_hq(); end if;
  if not ok then raise exception 'You are not allowed to review this step.'; end if;
  insert into public.finance_reviews (request_id, version, step, reviewer_id, decision, note, covering) values (p_id, r.version, p_step, auth.uid(), p_decision, nullif(trim(p_note), ''), cover);
  nxt := case when p_decision = 'rejected' then 'rejected' when p_decision = 'returned' then 'returned'
    when p_step = 'finance' then 'pending_department' when p_step = 'department' then 'pending_final' else 'approved' end;
  update public.finance_requests set status = nxt, updated_at = now() where id = p_id;
  perform public.log_event('finance.request.' || p_decision, 'finance_request', p_id::text, r.company_id, jsonb_build_object('step', p_step));
  return nxt;
end $$;

create function public.fin_pay(p_id uuid, p_amount bigint, p_ref text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'approved' then raise exception 'Only an approved request can be paid.'; end if;
  if not public.fin_is_manager(r.company_id) then raise exception 'Only a finance manager can record a payment.'; end if;
  if r.requester_id = auth.uid() then raise exception 'You cannot record the payment for your own request.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount that was paid.'; end if;
  if char_length(coalesce(trim(p_ref), '')) < 4 then raise exception 'Enter the payment reference (at least 4 characters).'; end if;
  begin
    update public.finance_requests set status = 'paid', paid_amount = p_amount, payment_ref = trim(p_ref), paid_by = auth.uid(), paid_at = now(), updated_at = now() where id = p_id;
  exception when unique_violation then raise exception 'That payment reference was already used on another request.'; end;
  perform public.log_event('finance.request.paid', 'finance_request', p_id::text, r.company_id, jsonb_build_object('amount', p_amount));
end $$;

create function public.fin_reconcile(p_id uuid, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.finance_requests%rowtype;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'paid' then raise exception 'Only a paid request can be reconciled.'; end if;
  if not public.fin_is_finance(r.company_id) then raise exception 'Only finance can reconcile.'; end if;
  if auth.uid() = r.paid_by or auth.uid() = r.requester_id then raise exception 'Someone else must reconcile this payment.'; end if;
  if r.paid_amount <> r.amount and char_length(coalesce(trim(p_note), '')) < 10 then raise exception 'The amount paid differs from the amount approved. Explain the difference (at least 10 characters).'; end if;
  update public.finance_requests set status = 'reconciled', reconciled_by = auth.uid(), reconciled_at = now(), variance_note = nullif(trim(p_note), ''), updated_at = now() where id = p_id;
  perform public.log_event('finance.request.reconciled', 'finance_request', p_id::text, r.company_id, '{}');
end $$;

revoke all on function public.fin_submit, public.fin_edit, public.fin_cancel, public.fin_review, public.fin_pay, public.fin_reconcile, public.fin_is_manager, public.fin_is_finance, public.fin_log from public, anon;
grant execute on function public.fin_submit, public.fin_edit, public.fin_cancel, public.fin_review, public.fin_pay, public.fin_reconcile, public.fin_is_manager, public.fin_is_finance, public.fin_budget_status to authenticated;
