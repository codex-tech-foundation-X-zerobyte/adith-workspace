-- Marketplace payments. Buyers pay through Paystack; each seller has a Paystack subaccount, so the seller's share is settled to
-- the seller and our fee stays with us. An order always belongs to ONE seller (that is what a subaccount charge allows).
-- Browsers never write to these tables: the server does, with the service key, through the functions below.

alter table public.templates
  add column extended_price_cents bigint check (extended_price_cents is null or extended_price_cents between 1 and 1000000000),
  add column rights_confirmed boolean not null default false;
alter table public.templates drop constraint templates_price_cents_check;
alter table public.templates alter column price_cents type bigint;
alter table public.templates add constraint templates_price_cents_check check (price_cents between 0 and 1000000000);

-- A seller must say they own what they list before it can go to review.
create function public.templates_rights_guard() returns trigger language plpgsql as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' and not new.rights_confirmed then
    raise exception 'Confirm that you own the rights to this template before submitting it.';
  end if;
  return new;
end $$;
create trigger templates_rights before update on public.templates for each row execute function public.templates_rights_guard();

-- Payout accounts live in their own table that no browser can read or write: only the server (service key) touches it.
-- The seller's bank account number is never stored here; Paystack keeps it and gives back this subaccount code.
create table public.vendor_payouts (
  vendor_id uuid primary key references public.vendors(id) on delete cascade,
  subaccount text not null check (subaccount ~ '^ACCT_[A-Za-z0-9]{6,40}$'),
  bank text check (bank is null or char_length(bank) <= 80),
  set_at timestamptz not null default now()
);
alter table public.vendor_payouts enable row level security;
revoke all on public.vendor_payouts from anon, authenticated;

-- Settings HQ controls. One row. Payments stay off until HQ switches them on.
create table public.market_settings (
  id boolean primary key default true check (id),
  fee_percent numeric(4,1) not null default 15 check (fee_percent between 0 and 50),
  tax_percent numeric(4,1) not null default 0 check (tax_percent between 0 and 30),
  payments_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.market_settings default values;
alter table public.market_settings enable row level security;
create policy ms_read on public.market_settings for select to anon, authenticated using (true);
revoke insert, update, delete on public.market_settings from anon, authenticated;

create function public.market_set_settings(p_fee numeric, p_tax numeric, p_enabled boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_hq() then raise exception 'Only HQ can change this.'; end if;
  if p_fee is null or p_fee < 0 or p_fee > 50 or p_tax is null or p_tax < 0 or p_tax > 30 or p_enabled is null then raise exception 'The fee is 0 to 50 percent and the tax 0 to 30 percent.'; end if;
  update public.market_settings set fee_percent = round(p_fee, 1), tax_percent = round(p_tax, 1), payments_enabled = p_enabled, updated_at = now();
  perform public.log_event('market.settings', 'market_settings', 'main', null, jsonb_build_object('fee', p_fee, 'tax', p_tax, 'enabled', p_enabled));
end $$;
revoke all on function public.market_set_settings from public, anon;
grant execute on function public.market_set_settings to authenticated;

create table public.market_orders (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id),
  buyer_id uuid references auth.users(id) on delete set null,
  buyer_email text not null check (buyer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(buyer_email) <= 200),
  buyer_name text not null check (char_length(buyer_name) between 2 and 100),
  access_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  currency text not null default 'NGN' check (currency ~ '^[A-Z]{3}$'),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  tax_cents bigint not null check (tax_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  fee_cents bigint not null check (fee_cents >= 0),        -- our share of the subtotal
  vendor_cents bigint not null check (vendor_cents >= 0),  -- the seller's share
  fee_percent numeric(4,1) not null, tax_percent numeric(4,1) not null,
  reference text not null unique,
  created_at timestamptz not null default now(), paid_at timestamptz, refunded_at timestamptz
);
create index on public.market_orders (vendor_id, created_at desc);
create index on public.market_orders (buyer_id);
create index on public.market_orders (status, created_at desc);
create table public.market_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.market_orders(id) on delete cascade,
  template_id uuid references public.templates(id) on delete set null,
  title text not null,
  licence text not null check (licence in ('standard','extended')),
  unit_cents bigint not null check (unit_cents >= 0),
  licence_code text unique
);
create index on public.market_order_items (order_id);
alter table public.market_orders enable row level security;
alter table public.market_order_items enable row level security;
create policy mo_read on public.market_orders for select to authenticated using (
  buyer_id = auth.uid() or public.is_hq() or exists (select 1 from public.vendors v where v.id = vendor_id and v.user_id = auth.uid()));
create policy moi_read on public.market_order_items for select to authenticated using (
  exists (select 1 from public.market_orders o where o.id = order_id and (o.buyer_id = auth.uid() or public.is_hq() or exists (select 1 from public.vendors v where v.id = o.vendor_id and v.user_id = auth.uid()))));
revoke all on public.market_orders, public.market_order_items from anon;
revoke insert, update, delete on public.market_orders, public.market_order_items from authenticated;

-- Server only ------------------------------------------------------------------------------------------------------------
create function public.market_set_payout(p_vendor uuid, p_code text, p_bank text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.vendors where id = p_vendor and status = 'approved') then raise exception 'Seller not found or not approved.'; end if;
  insert into public.vendor_payouts (vendor_id, subaccount, bank) values (p_vendor, p_code, left(p_bank, 80))
  on conflict (vendor_id) do update set subaccount = excluded.subaccount, bank = excluded.bank, set_at = now();
end $$;

-- p_items: [{"template_id": "...", "licence": "standard"|"extended"}]. Prices are read here, never taken from the browser.
create function public.market_create_order(p_email text, p_name text, p_buyer uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.market_settings%rowtype; v public.vendors%rowtype; payout text; vid uuid; e jsonb; t public.templates%rowtype; lic text; cents bigint;
        sub bigint := 0; tax bigint; tot bigint; fee bigint; oid uuid := gen_random_uuid(); ref text := 'ADM-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 18); n int := 0;
begin
  select * into s from public.market_settings;
  if not s.payments_enabled then raise exception 'Payments are not switched on yet.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10 then raise exception 'Choose 1 to 10 templates.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 100 then raise exception 'Enter your name.'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    select * into t from public.templates where id = (e ->> 'template_id')::uuid and status = 'approved';
    if not found then raise exception 'One of the templates is no longer available.'; end if;
    if vid is null then vid := t.vendor_id; elsif vid <> t.vendor_id then raise exception 'Pay for one seller at a time.'; end if;
    n := n + 1;
  end loop;
  select * into v from public.vendors where id = vid and status = 'approved';
  select subaccount into payout from public.vendor_payouts where vendor_id = vid;
  if not found or payout is null then raise exception 'This seller cannot take payments yet.'; end if;
  insert into public.market_orders (id, vendor_id, buyer_id, buyer_email, buyer_name, status, subtotal_cents, tax_cents, total_cents, fee_cents, vendor_cents, fee_percent, tax_percent, reference)
  values (oid, vid, p_buyer, btrim(p_email), btrim(p_name), 'pending', 0, 0, 0, 0, 0, s.fee_percent, s.tax_percent, ref);
  for e in select * from jsonb_array_elements(p_items) loop
    select * into t from public.templates where id = (e ->> 'template_id')::uuid;
    lic := coalesce(e ->> 'licence', 'standard');
    if lic not in ('standard','extended') then raise exception 'Unknown licence.'; end if;
    cents := case when lic = 'extended' then t.extended_price_cents else t.price_cents end;
    if cents is null then raise exception 'That licence is not offered for %.', t.title; end if;
    insert into public.market_order_items (order_id, template_id, title, licence, unit_cents) values (oid, t.id, t.title, lic, cents);
    sub := sub + cents;
  end loop;
  tax := round(sub * s.tax_percent / 100); fee := round(sub * s.fee_percent / 100); tot := sub + tax;
  update public.market_orders set subtotal_cents = sub, tax_cents = tax, total_cents = tot, fee_cents = fee, vendor_cents = sub - fee where id = oid;
  return jsonb_build_object('order_id', oid, 'reference', ref, 'total_cents', tot, 'platform_cents', fee + tax, 'subaccount', payout, 'email', btrim(p_email),
    'token', (select access_token from public.market_orders where id = oid), 'currency', 'NGN');
end $$;

-- Called after Paystack confirms a payment. Safe to call twice; refuses an amount that does not match the order.
create function public.market_mark_paid(p_ref text, p_amount bigint, p_currency text) returns text language plpgsql security definer set search_path = '' as $$
declare o public.market_orders%rowtype; i record;
begin
  select * into o from public.market_orders where reference = p_ref for update;
  if not found then raise exception 'Unknown order.'; end if;
  if o.status = 'paid' or o.status = 'refunded' then return o.status; end if;
  if p_amount <> o.total_cents or p_currency <> o.currency then raise exception 'The amount paid does not match the order.'; end if;
  update public.market_orders set status = 'paid', paid_at = now() where id = o.id;
  for i in select id from public.market_order_items where order_id = o.id and licence_code is null loop
    update public.market_order_items set licence_code = 'ADITH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) where id = i.id;
  end loop;
  return 'paid';
end $$;

create function public.market_mark_failed(p_ref text) returns void language sql security definer set search_path = '' as $$
  update public.market_orders set status = 'failed' where reference = p_ref and status = 'pending';
$$;

-- The file path of a paid item, for the person who bought it (by link token or by account).
create function public.market_download_path(p_item uuid, p_token text, p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select t.code_path from public.market_order_items i join public.market_orders o on o.id = i.order_id join public.templates t on t.id = i.template_id
  where i.id = p_item and o.status = 'paid' and ((p_token is not null and o.access_token = p_token) or (p_user is not null and o.buyer_id = p_user));
$$;

create function public.market_order_public(p_order uuid, p_token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'reference', o.reference, 'currency', o.currency, 'subtotal_cents', o.subtotal_cents, 'tax_cents', o.tax_cents, 'total_cents', o.total_cents,
    'buyer_name', o.buyer_name, 'seller', (select display_name from public.vendors where id = o.vendor_id), 'created_at', o.created_at,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'licence', i.licence, 'unit_cents', i.unit_cents, 'licence_code', i.licence_code, 'has_file', t.code_path is not null) order by i.title), '[]'::jsonb)
              from public.market_order_items i left join public.templates t on t.id = i.template_id where i.order_id = o.id))
  from public.market_orders o where o.id = p_order and o.access_token = p_token;
$$;

create function public.market_mark_refunded(p_order uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_hq() then raise exception 'Only HQ can do this.'; end if;
  update public.market_orders set status = 'refunded', refunded_at = now() where id = p_order and status = 'paid';
  perform public.log_event('market.refunded', 'market_order', p_order::text, null, '{}');
end $$;
revoke all on function public.market_mark_refunded from public, anon;
grant execute on function public.market_mark_refunded to authenticated;

revoke all on function public.market_set_payout, public.market_create_order, public.market_mark_paid, public.market_mark_failed, public.market_download_path, public.market_order_public from public, anon, authenticated;
grant execute on function public.market_set_payout, public.market_create_order, public.market_mark_paid, public.market_mark_failed, public.market_download_path, public.market_order_public to service_role;
