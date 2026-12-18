\set ON_ERROR_STOP off
\set A 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set B 'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb'
\set S '11111111-1111-4111-8111-111111111111'
\set C '22222222-2222-4222-8222-222222222222'
\set HQ '33333333-3333-4333-8333-333333333333'
\set H '88888888-8888-4888-8888-888888888881'
\set W '88888888-8888-4888-8888-888888888882'
\set X '88888888-8888-4888-8888-888888888883'
insert into auth.users (id,email) values (:'S','staff@x.test'),(:'C','client@x.test'),(:'HQ','hq@x.test'),(:'H','hr@x.test'),(:'W','worker@x.test'),(:'X','other@x.test') on conflict do nothing;
insert into public.groups (id, name) values ('99999999-9999-4999-8999-999999999999','Group') on conflict do nothing;
insert into public.companies (id, group_id, slug, name) values (:'A','99999999-9999-4999-8999-999999999999','co-a','Company A'),(:'B','99999999-9999-4999-8999-999999999999','co-b','Company B') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'S',:'A','member'),(:'H',:'A','member'),(:'W',:'A','member'),(:'C',:'A','client'),(:'X',:'B','member') on conflict do nothing;
insert into public.memberships (user_id, company_id, role) values (:'HQ',null,'group_admin') on conflict do nothing;
update public.profiles set full_name = 'Sam Staff' where id = :'S'; update public.profiles set full_name = 'Hana HR' where id = :'H';
\set ON_ERROR_STOP off
set app.reviewing = 'on';
insert into public.vendors (id, user_id, display_name, slug, status) values ('11111111-aaaa-4aaa-8aaa-111111111111', :'S', 'Studio Nine', 'studio-nine', 'approved'), ('22222222-aaaa-4aaa-8aaa-222222222222', :'H', 'Pixel Forge', 'pixel-forge', 'approved');
insert into public.templates (id, vendor_id, slug, title, category, summary, price_cents, extended_price_cents, status, code_path, rights_confirmed) values
 ('aaaa1111-1111-4111-8111-111111111111', '11111111-aaaa-4aaa-8aaa-111111111111', 'site-one', 'Site One', 'website', 'A clean website template', 1000000, 5000000, 'approved', '11111111-aaaa-4aaa-8aaa-111111111111/site-one.zip', true),
 ('aaaa2222-2222-4222-8222-222222222222', '11111111-aaaa-4aaa-8aaa-111111111111', 'app-two', 'App Two', 'app', 'A mobile app template', 2500000, null, 'approved', null, true),
 ('aaaa3333-3333-4333-8333-333333333333', '22222222-aaaa-4aaa-8aaa-222222222222', 'kit-three', 'Kit Three', 'kit', 'A user interface kit', 500000, null, 'approved', null, true),
 ('aaaa4444-4444-4444-8444-444444444444', '11111111-aaaa-4aaa-8aaa-111111111111', 'draft-four', 'Draft Four', 'website', 'Not public template', 100000, null, 'draft', null, false);
reset app.reviewing;
\echo === payments are off by default
set role service_role;
select 'create while off (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"standard"}]');
reset role;
\echo === HQ settings
set role authenticated; set request.jwt.claim.sub = :'S';
select 'seller changes settings (expect error)' t; select public.market_set_settings(15, 0, true);
set request.jwt.claim.sub = :'HQ';
select 'fee 60 (expect error)' t; select public.market_set_settings(60, 0, true);
select public.market_set_settings(15, 7.5, true);
reset role;
select 'settings now' t, fee_percent, tax_percent, payments_enabled from public.market_settings;
\echo === seller has no payout account yet
set role service_role;
select 'no subaccount (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"standard"}]');
select public.market_set_payout('11111111-aaaa-4aaa-8aaa-111111111111', 'ACCT_abc123def456', 'Access Bank');
reset role;
\echo === a seller cannot set or read payout accounts (expect errors)
set role authenticated; set request.jwt.claim.sub = :'S';
insert into public.vendor_payouts (vendor_id, subaccount) values ('11111111-aaaa-4aaa-8aaa-111111111111', 'ACCT_evil000111');
select 'and cannot read payout accounts (expect error)' t; select * from public.vendor_payouts;
reset role;
\echo === creating orders
set role service_role;
select 'draft template (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa4444-4444-4444-8444-444444444444","licence":"standard"}]');
select 'extended not offered (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa2222-2222-4222-8222-222222222222","licence":"extended"}]');
select 'two sellers (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"standard"},{"template_id":"aaaa3333-3333-4333-8333-333333333333","licence":"standard"}]');
select 'bad licence (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"free"}]');
select 'eleven items (expect error)' t; select public.market_create_order('b@x.test', 'Buyer', null, (select jsonb_agg(jsonb_build_object('template_id','aaaa1111-1111-4111-8111-111111111111','licence','standard')) from generate_series(1,11)));
select public.market_create_order('b@x.test', 'Buyer One', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"extended"},{"template_id":"aaaa2222-2222-4222-8222-222222222222","licence":"standard"}]') as o \gset
select 'order: 50000 + 25000 = 75000 naira; tax 7.5% = 5625; total 80625; fee 15% = 11250; platform keeps 16875' t,
  (:'o'::jsonb->>'total_cents') total, (:'o'::jsonb->>'platform_cents') platform, :'o'::jsonb->>'subaccount' sub;
select :'o'::jsonb->>'order_id' as oid, :'o'::jsonb->>'reference' as ref, :'o'::jsonb->>'token' as tok \gset
reset role;
select 'stored split: seller gets subtotal minus fee (expect 63750)' t, subtotal_cents, tax_cents, total_cents, fee_cents, vendor_cents, status from public.market_orders where id = :'oid';
select 'platform fee + tax + seller = total' t, (fee_cents + tax_cents + vendor_cents = total_cents) ok from public.market_orders where id = :'oid';
\echo === settings changed after: the order keeps its own percentages
set role authenticated; set request.jwt.claim.sub = :'HQ'; select public.market_set_settings(20, 0, true); reset role;
select 'order still at 15 percent' t, fee_percent, tax_percent from public.market_orders where id = :'oid';
\echo === paying
set role service_role;
select 'wrong amount (expect error)' t; select public.market_mark_paid(:'ref', 1000, 'NGN');
select 'wrong currency (expect error)' t; select public.market_mark_paid(:'ref', 8062500, 'USD');
select 'unknown reference (expect error)' t; select public.market_mark_paid('ADM-nope', 8062500, 'NGN');
select 'paid' t, public.market_mark_paid(:'ref', 8062500, 'NGN');
select 'paying twice is harmless' t, public.market_mark_paid(:'ref', 8062500, 'NGN');
reset role;
select 'two licence codes issued, all unique' t, count(licence_code), count(distinct licence_code), min(licence_code) ~ '^ADITH-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' as shape from public.market_order_items where order_id = :'oid';
\echo === download rules
select id as item from public.market_order_items where order_id = :'oid' and title = 'Site One' \gset
set role service_role;
select 'with the right token: file path' t, public.market_download_path(:'item', :'tok', null);
select 'wrong token: nothing' t, public.market_download_path(:'item', 'nottherighttoken', null) is null as none;
select 'no token, not the buyer: nothing' t, public.market_download_path(:'item', null, :'H') is null as none;
select 'public order view with token' t, public.market_order_public(:'oid', :'tok')->>'status' status, jsonb_array_length(public.market_order_public(:'oid', :'tok')->'items') items;
select 'public order view with wrong token' t, public.market_order_public(:'oid', 'x') is null as none;
reset role;
\echo === an unpaid order never gives files
set role service_role;
select public.market_create_order('c@x.test', 'Buyer Two', null, '[{"template_id":"aaaa1111-1111-4111-8111-111111111111","licence":"standard"}]') as o2 \gset
select :'o2'::jsonb->>'token' as tok2, :'o2'::jsonb->>'reference' as ref2, :'o2'::jsonb->>'order_id' as oid2 \gset
select id as item2 from public.market_order_items where order_id = :'oid2' \gset
select 'pending order, valid token: nothing' t, public.market_download_path(:'item2', :'tok2', null) is null as none;
select public.market_mark_failed(:'ref2');
reset role;
select 'failed' t, status from public.market_orders where id = :'oid2';
\echo === who can read orders
set role authenticated; set request.jwt.claim.sub = :'S';
select 'seller Studio Nine sees its 2 orders' t, count(*) from public.market_orders;
set request.jwt.claim.sub = :'H';
select 'other seller sees none (expect 0)' t, count(*) from public.market_orders;
select 'and no items (expect 0)' t, count(*) from public.market_order_items;
set request.jwt.claim.sub = :'C';
select 'a client sees none (expect 0)' t, count(*) from public.market_orders;
set request.jwt.claim.sub = :'HQ';
select 'HQ sees all' t, count(*) from public.market_orders;
select public.market_mark_refunded(:'oid');
select 'refund only affects paid orders; refunded now' t, status from public.market_orders where id = :'oid';
select 'HQ cannot edit orders directly (expect error)' t; update public.market_orders set total_cents = 1;
set request.jwt.claim.sub = :'S';
select 'seller cannot refund (expect error)' t; select public.market_mark_refunded(:'oid');
select 'seller cannot read the server functions (expect error)' t; select public.market_create_order('a@b.cd', 'Hacker', null, '[]');
reset role;
select 'refunded order: downloads stop' t; set role service_role; select public.market_download_path(:'item', :'tok', null) is null as none; reset role;
\echo === submit rules
update public.templates set code_path = '11111111-aaaa-4aaa-8aaa-111111111111/draft-four.zip' where id = 'aaaa4444-4444-4444-8444-444444444444';
set role authenticated; set request.jwt.claim.sub = :'S';
select 'submitting without the rights box (expect error)' t; select public.submit_template('aaaa4444-4444-4444-8444-444444444444');
update public.templates set rights_confirmed = true where id = 'aaaa4444-4444-4444-8444-444444444444';
select public.submit_template('aaaa4444-4444-4444-8444-444444444444');
select 'submitted after confirming' t, status from public.templates where id = 'aaaa4444-4444-4444-8444-444444444444';
reset role;
