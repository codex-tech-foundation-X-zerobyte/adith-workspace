-- Borrowed from Codex platform (audit 2026-12-30): payroll, support desk, trash/restore.
-- Fund requests already exist in Finance (0024). No payments are executed here:
-- payroll records batches/items and who authorised/paid, money moves outside.

create table public.payroll_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  period_label text not null check (char_length(period_label) between 3 and 40),
  status text not null default 'draft' check (status in ('draft','authorised','paid','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  authorised_by uuid references auth.users(id) on delete set null,
  authorised_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.payroll_batches(id) on delete cascade,
  recipient_name text not null check (char_length(recipient_name) between 2 and 120),
  recipient_user uuid references auth.users(id) on delete set null,
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','paid','held')),
  payment_ref text check (char_length(payment_ref) between 4 and 80),
  created_at timestamptz not null default now()
);
create index payroll_batches_company on public.payroll_batches(company_id, status);
create index payroll_items_batch on public.payroll_items(batch_id);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  details text not null default '' check (char_length(details) <= 4000),
  requester_name text not null default '' check (char_length(requester_name) <= 120),
  requester_contact text not null default '' check (char_length(requester_contact) <= 160),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','waiting','resolved','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.support_callbacks (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  note text not null check (char_length(note) between 2 and 1000),
  due_at timestamptz,
  done_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index support_tickets_company on public.support_tickets(company_id, status);

-- Generic trash: deleted records land here with a snapshot, restorable by admins.
create table public.trash_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  kind text not null check (char_length(kind) between 2 and 60),
  title text not null check (char_length(title) between 1 and 200),
  payload jsonb not null default '{}',
  deleted_by uuid references auth.users(id) on delete set null,
  deleted_at timestamptz not null default now(),
  restored_at timestamptz,
  restored_by uuid references auth.users(id) on delete set null
);
create index trash_company on public.trash_items(company_id, deleted_at desc);

alter table public.payroll_batches enable row level security;
alter table public.payroll_items enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_callbacks enable row level security;
alter table public.trash_items enable row level security;

create policy pb_all on public.payroll_batches for all to authenticated
  using (public.fin_is_finance(company_id) or public.is_company_admin(company_id))
  with check (public.fin_is_finance(company_id) or public.is_company_admin(company_id));
create policy pi_all on public.payroll_items for all to authenticated
  using (exists (select 1 from public.payroll_batches b where b.id = batch_id))
  with check (exists (select 1 from public.payroll_batches b where b.id = batch_id));
create policy st_all on public.support_tickets for all to authenticated
  using (public.is_hq() or public.is_staff(company_id))
  with check (public.is_hq() or public.is_staff(company_id));
create policy sc_all on public.support_callbacks for all to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id))
  with check (exists (select 1 from public.support_tickets t where t.id = ticket_id));
create policy tr_all on public.trash_items for all to authenticated
  using (public.is_hq() or (company_id is not null and public.is_company_admin(company_id)))
  with check (public.is_hq() or (company_id is not null and public.is_company_admin(company_id)));
