-- ── 1. transactions ──────────────────────────────────────────
create table if not exists transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  type        text not null check (type in ('income', 'expense')),
  description text,
  amount      numeric(12, 2) not null,
  category    text not null,
  created_at  timestamptz not null default now()
);

alter table transactions enable row level security;

create policy "transactions: owner only"
  on transactions for all
  using  ((auth.jwt() ->> 'sub') = transactions.user_id)
  with check ((auth.jwt() ->> 'sub') = transactions.user_id);

create index if not exists transactions_user_id_idx on transactions (user_id);
create index if not exists transactions_created_at_idx on transactions (created_at desc);

-- ── 2. loans ─────────────────────────────────────────────────
create table if not exists loans (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  lender_name  text not null,
  description  text,
  total_amount numeric(12, 2) not null,
  due_date     date,
  created_at   timestamptz not null default now()
);

alter table loans enable row level security;

create policy "loans: owner only"
  on loans for all
  using  ((auth.jwt() ->> 'sub') = loans.user_id)
  with check ((auth.jwt() ->> 'sub') = loans.user_id);

create index if not exists loans_user_id_idx on loans (user_id);

-- ── 3. loan_payments ─────────────────────────────────────────
create table if not exists loan_payments (
  id      uuid primary key default gen_random_uuid(),
  loan_id uuid not null references loans (id) on delete cascade,
  user_id text not null,
  amount  numeric(12, 2) not null,
  note    text,
  paid_at timestamptz not null default now()
);

alter table loan_payments enable row level security;

create policy "loan_payments: owner only"
  on loan_payments for all
  using  ((auth.jwt() ->> 'sub') = loan_payments.user_id)
  with check ((auth.jwt() ->> 'sub') = loan_payments.user_id);

create index if not exists loan_payments_loan_id_idx on loan_payments (loan_id);
create index if not exists loan_payments_user_id_idx on loan_payments (user_id);

-- ── 4. savings_goals ─────────────────────────────────────────
create table if not exists savings_goals (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null,
  name           text not null,
  target_amount  numeric(12, 2) not null,
  current_amount numeric(12, 2) not null default 0,
  target_date    date,
  created_at     timestamptz not null default now()
);

alter table savings_goals enable row level security;

create policy "savings_goals: owner only"
  on savings_goals for all
  using  ((auth.jwt() ->> 'sub') = savings_goals.user_id)
  with check ((auth.jwt() ->> 'sub') = savings_goals.user_id);

create index if not exists savings_goals_user_id_idx on savings_goals (user_id);

-- ── 5. budget_goals ──────────────────────────────────────────
create table if not exists budget_goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  name          text not null,
  category      text not null,
  monthly_limit numeric(12, 2) not null,
  created_at    timestamptz not null default now()
);

alter table budget_goals enable row level security;

create policy "budget_goals: owner only"
  on budget_goals for all
  using  ((auth.jwt() ->> 'sub') = budget_goals.user_id)
  with check ((auth.jwt() ->> 'sub') = budget_goals.user_id);

create index if not exists budget_goals_user_id_idx on budget_goals (user_id);

-- ── 6. recurring_expenses ────────────────────────────────────
create table if not exists recurring_expenses (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  name          text not null,
  amount        numeric(12, 2) not null,
  category      text not null,
  due_day       integer not null check (due_day between 1 and 31),
  active        boolean not null default true,
  frequency     text not null default 'monthly',
  notes         text,
  next_due_date date,
  created_at    timestamptz not null default now()
);

alter table recurring_expenses enable row level security;

create policy "recurring_expenses: owner only"
  on recurring_expenses for all
  using  ((auth.jwt() ->> 'sub') = recurring_expenses.user_id)
  with check ((auth.jwt() ->> 'sub') = recurring_expenses.user_id);

create index if not exists recurring_expenses_user_id_idx on recurring_expenses (user_id);
