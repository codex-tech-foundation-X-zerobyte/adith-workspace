\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set R '44444444-4444-4444-8444-444444444444'
\set O '55555555-5555-4555-8555-555555555555'
\set M '66666666-6666-4666-8666-666666666666'
\set DM '77777777-7777-4777-8777-777777777777'
\set HQ '33333333-3333-4333-8333-333333333333'
\set S '11111111-1111-4111-8111-111111111111'
\set C '22222222-2222-4222-8222-222222222222'
insert into auth.users (id,email) values (:'R','r@x'),(:'O','o@x'),(:'M','m@x'),(:'DM','dm@x') on conflict do nothing;
insert into public.departments (id, company_id, name) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', :'A', 'Engineering');
insert into public.memberships (user_id, company_id, department_id, role) values (:'R', :'A', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'member'),(:'DM', :'A', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'manager'),(:'O', :'A', null, 'member'),(:'M', :'A', null, 'member');
insert into public.finance_members (user_id, company_id, role) values (:'O', :'A', 'officer'),(:'M', :'A', 'manager');
set role authenticated;
\echo === SUBMIT
set request.jwt.claim.sub = :'C';
select 'client submits (expect error)' t; select public.fin_submit(:'A', null, 'Laptops', '', 100000, 'equipment', null, null);
set request.jwt.claim.sub = :'R';
select public.fin_submit(:'A', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Four laptops', 'For the design team', 50000000, 'equipment', 'Dell', current_date) as rid \gset
select 'submitted' t, status, version from public.finance_requests where id = :'rid';
\echo === REVIEW RULES
select 'requester reviews own (expect error)' t; select public.fin_review(:'rid', 1, 'finance', 'approved');
set request.jwt.claim.sub = :'S';
select 'unrelated member sees request (expect 0)' t, count(*) from public.finance_requests;
select 'unrelated member reviews (expect error)' t; select public.fin_review(:'rid', 1, 'finance', 'approved');
set request.jwt.claim.sub = :'O';
select 'officer sees request (expect 1)' t, count(*) from public.finance_requests;
select 'finance reviews wrong step (expect error)' t; select public.fin_review(:'rid', 1, 'department', 'approved');
select 'finance reviews with old version (expect error)' t; select public.fin_review(:'rid', 9, 'finance', 'approved');
select 'reject without reason (expect error)' t; select public.fin_review(:'rid', 1, 'finance', 'rejected');
select 'finance approves' t, public.fin_review(:'rid', 1, 'finance', 'approved', 'Within plan');
select 'finance cannot review the department step (expect error)' t; select public.fin_review(:'rid', 1, 'department', 'approved');
set request.jwt.claim.sub = :'DM';
select 'department manager sees it (expect 1)' t, count(*) from public.finance_requests;
select 'department manager approves' t, public.fin_review(:'rid', 1, 'department', 'approved');
set request.jwt.claim.sub = :'DM';
select 'department manager cannot do final (expect error)' t; select public.fin_review(:'rid', 1, 'final', 'approved');
set request.jwt.claim.sub = :'HQ';
select 'HQ final approval' t, public.fin_review(:'rid', 1, 'final', 'approved');
reset role;
select 'status' t, status from public.finance_requests where id = :'rid';
\echo === EDIT AFTER APPROVAL
set role authenticated; set request.jwt.claim.sub = :'R';
select 'requester edits approved request (expect error)' t; select public.fin_edit(:'rid', 'x y z', '', 1, 'equipment', null, null);
select 'requester cancels approved request (expect error)' t; select public.fin_cancel(:'rid');
select 'direct update blocked (expect error)' t; update public.finance_requests set amount = 1 where id = :'rid';
\echo === PAYMENT
set request.jwt.claim.sub = :'O';
select 'officer pays (expect error: only manager)' t; select public.fin_pay(:'rid', 50000000, 'TRX-0001');
set request.jwt.claim.sub = :'M';
select 'pay with short reference (expect error)' t; select public.fin_pay(:'rid', 50000000, 'ab');
select 'manager records payment (different amount)' t; select public.fin_pay(:'rid', 49000000, 'TRX-0001');
select 'manager cannot reconcile own payment (expect error)' t; select public.fin_reconcile(:'rid', 'x');
set request.jwt.claim.sub = :'O';
select 'reconcile with a difference and no note (expect error)' t; select public.fin_reconcile(:'rid');
select 'reconcile with explanation' t; select public.fin_reconcile(:'rid', 'Supplier gave a discount on delivery');
reset role;
select 'final' t, status, paid_amount, payment_ref, reconciled_by is not null as reconciled from public.finance_requests where id = :'rid';
select 'review trail' t, step, decision, covering from public.finance_reviews order by created_at;
\echo === SECOND REQUEST: duplicate ref, return, edit, version
set role authenticated; set request.jwt.claim.sub = :'R';
select public.fin_submit(:'A', null, 'Conference travel', '', 3000000, 'travel', null, null) as rid2 \gset
set request.jwt.claim.sub = :'O';
select 'officer returns' t, public.fin_review(:'rid2', 1, 'finance', 'returned', 'Please add the agenda');
set request.jwt.claim.sub = :'R';
select 'requester edits returned' t; select public.fin_edit(:'rid2', 'Conference travel', 'Agenda attached', 3200000, 'travel', null, null);
select 'status and version after edit' t, status, version from public.finance_requests where id = :'rid2';
set request.jwt.claim.sub = :'O';
select 'review with the old version (expect error)' t; select public.fin_review(:'rid2', 1, 'finance', 'approved');
select 'approve new version' t, public.fin_review(:'rid2', 2, 'finance', 'approved');
set request.jwt.claim.sub = :'HQ';
select 'HQ covers department step' t, public.fin_review(:'rid2', 2, 'department', 'approved');
select 'HQ final' t, public.fin_review(:'rid2', 2, 'final', 'approved');
set request.jwt.claim.sub = :'M';
select 'duplicate payment reference (expect error)' t; select public.fin_pay(:'rid2', 3200000, 'trx-0001');
\echo === BUDGETS
select 'manager creates budget' t; insert into public.finance_budgets (company_id, name, category, period, starts_on, amount) values (:'A', 'Equipment', 'equipment', 'quarter', date_trunc('quarter', current_date)::date, 100000000) returning id \gset
set request.jwt.claim.sub = :'O';
select 'officer cannot create budget (expect error)' t; insert into public.finance_budgets (company_id, name, period, starts_on, amount) values (:'A', 'X', 'month', current_date, 5);
select 'budget status' t, pending, approved, paid, reconciled from public.fin_budget_status(:'A');
set request.jwt.claim.sub = :'R';
select 'requester sees budgets (expect 0)' t, count(*) from public.finance_budgets;
reset role;
select 'change log rows' t, table_name, action from public.finance_change_log;
\echo === ALLOCATION AND RENEWALS
insert into public.companies (id, group_id, slug, name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','99999999-9999-4999-8999-999999999999','co-b','Company B');
set role authenticated; set request.jwt.claim.sub = :'M';
select 'allocate A to B' t; insert into public.finance_allocations (from_company, to_company, amount, note) values (:'A', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 2500000, 'Shared tooling');
select 'allocate to self (expect error)' t; insert into public.finance_allocations (from_company, to_company, amount) values (:'A', :'A', 5);
select 'add renewal' t; insert into public.finance_renewals (company_id, name, amount, frequency, next_due, critical) values (:'A', 'Domain and hosting', 1500000, 'yearly', current_date + 20, true);
set request.jwt.claim.sub = :'R';
select 'requester sees renewals (expect 0)' t, count(*) from public.finance_renewals;
select 'member cannot set currency (expect 0 rows updated)' t; update public.finance_settings set currency = 'USD' returning currency;
set request.jwt.claim.sub = :'HQ';
select 'HQ sets currency' t; update public.finance_settings set currency = 'USD' returning currency;
