-- #588: AI Credits per Host, attempt limits and a daily Neuron budget. Only new objects, so the live frontend is not affected.
-- Grant credits: insert into public.ai_credit_ledger (user_id, kind, credits) values ('<user id>', 'grant', 5);

create table if not exists public.ai_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  -- set null, not cascade: a deleted User's Neurons must stay counted against today's budget
  user_id uuid references auth.users(id) on delete set null,
  feature text not null default 'schedule_import' check (feature in ('schedule_import')),
  kind text not null check (kind in ('attempt', 'grant')),
  credits integer,
  neurons_reserved numeric,
  neurons_used numeric,
  -- An attempt that is not settled by this time gives its credit back
  expires_at timestamptz,
  settled_at timestamptz,
  credit_spent boolean,
  created_at timestamptz not null default now(),
  constraint ai_credit_ledger_kind_columns check (
    case kind
      when 'grant' then
        coalesce(credits > 0, false)
        and num_nonnulls(neurons_reserved, neurons_used, expires_at, settled_at, credit_spent) = 0
      else
        credits is null and num_nonnulls(neurons_reserved, expires_at) = 2
    end
  )
);

create index if not exists ai_credit_ledger_user_idx on public.ai_credit_ledger (user_id, created_at);
create index if not exists ai_credit_ledger_created_idx on public.ai_credit_ledger (created_at);

alter table public.ai_credit_ledger enable row level security;

drop policy if exists "Hosts read their own AI Credit rows" on public.ai_credit_ledger;
create policy "Hosts read their own AI Credit rows"
  on public.ai_credit_ledger for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.ai_credit_ledger from public, anon, authenticated, service_role;
grant select on table public.ai_credit_ledger to authenticated, service_role;

-- The monthly credits are used first: only what a Bangkok month holds above them comes out of the grants.
create or replace function public.ai_credit_balance(p_user_id uuid, p_now timestamptz)
returns table (credits_left integer, monthly_total integer, granted_left integer, reset_date date)
language sql
stable
security definer
set search_path = public
as $$
  -- Changing this re-reads past months, so it also changes the grants left
  with allowance as (select 10 as monthly),
  held as (
    select date_trunc('month', created_at at time zone 'Asia/Bangkok') as month, count(*) as credits
      from public.ai_credit_ledger
     where user_id = p_user_id
       and kind = 'attempt'
       and (credit_spent or (settled_at is null and expires_at > p_now))
     group by 1
  ),
  totals as (
    select
      coalesce((select credits from held where month = date_trunc('month', p_now at time zone 'Asia/Bangkok')), 0) as this_month,
      coalesce((select sum(greatest(held.credits - allowance.monthly, 0)) from held, allowance), 0) as granted_spent,
      coalesce((select sum(credits) from public.ai_credit_ledger where user_id = p_user_id and kind = 'grant'), 0) as granted
  )
  select
    (greatest(monthly - this_month, 0) + greatest(granted - granted_spent, 0))::integer,
    monthly,
    greatest(granted - granted_spent, 0)::integer,
    (date_trunc('month', p_now at time zone 'Asia/Bangkok') + interval '1 month')::date
  from totals, allowance;
$$;

-- p_now is for tests only, which call this as postgres. No API role can execute it.
create or replace function public.reserve_ai_credit_at(
  p_user_id uuid,
  p_reserve_neurons numeric,
  p_daily_neuron_budget numeric,
  p_now timestamptz
)
returns table (reservation_id uuid, credits_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  c_per_minute constant integer := 3;
  c_per_day constant integer := 20;
  -- Longer than any model call the Worker waits for
  c_settle_timeout constant interval := interval '5 minutes';
  v_now timestamptz;
  v_balance record;
  v_day_start timestamptz;
  v_used numeric;
  v_id uuid;
begin
  if p_user_id is null then
    raise exception 'invalid_argument' using errcode = '22023', hint = 'A user id is required.';
  end if;

  -- NaN and Infinity compare above every number, so both fail the upper bound
  if not coalesce(p_reserve_neurons > 0 and p_reserve_neurons < 'infinity'::numeric, false)
     or not coalesce(p_daily_neuron_budget > 0 and p_daily_neuron_budget < 'infinity'::numeric, false) then
    raise exception 'invalid_argument'
      using errcode = '22023', hint = 'The reservation and the daily budget must be positive numbers.';
  end if;

  -- Lock order: the Host first, then the budget. Read the clock only after both.
  perform pg_advisory_xact_lock(hashtextextended('ai_credit:' || p_user_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('ai_neuron_budget', 0));
  v_now := coalesce(p_now, clock_timestamp());

  if not exists (
    select 1 from public.studios s
     where s.owner_id = p_user_id and s.verification_status = 'approved'
  ) then
    raise exception 'studio_not_approved'
      using errcode = 'PT403', hint = 'Only an approved Studio can use AI Credits.';
  end if;

  select * into v_balance from public.ai_credit_balance(p_user_id, v_now);
  if v_balance.credits_left < 1 then
    raise exception 'no_ai_credits'
      using errcode = 'PT402', detail = v_balance.reset_date::text, hint = 'The monthly AI Credits are used up.';
  end if;

  -- Every attempt counts here, refunded ones too
  if (
    select count(*) from public.ai_credit_ledger l
     where l.user_id = p_user_id and l.kind = 'attempt'
       and l.created_at >= date_trunc('day', v_now, 'Asia/Bangkok')
  ) >= c_per_day then
    raise exception 'ai_day_limit'
      using errcode = 'PT429', hint = 'Too many attempts today. Try again tomorrow.';
  end if;

  if (
    select count(*) from public.ai_credit_ledger l
     where l.user_id = p_user_id and l.kind = 'attempt'
       and l.created_at > v_now - interval '1 minute'
  ) >= c_per_minute then
    raise exception 'ai_minute_limit'
      using errcode = 'PT429', hint = 'Too many attempts. Try again in a minute.';
  end if;

  -- The budget day is the UTC day, when the Cloudflare allowance resets. Which day a call that
  -- crosses the reset is billed to is not known, so it counts on both.
  v_day_start := date_trunc('day', v_now, 'UTC');
  select coalesce(sum(coalesce(l.neurons_used, l.neurons_reserved)), 0)
    into v_used
    from public.ai_credit_ledger l
   where l.kind = 'attempt'
     and l.created_at < v_day_start + interval '24 hours'
     and (
       l.created_at >= v_day_start
       -- Still in flight at the reset, or settled after it. No call lasts a day.
       or (
         l.created_at >= v_day_start - interval '24 hours'
         and (l.settled_at >= v_day_start or (l.settled_at is null and l.expires_at > v_now))
       )
     );

  if v_used + p_reserve_neurons > p_daily_neuron_budget then
    raise exception 'ai_budget_exhausted'
      using errcode = 'PT429', hint = 'The daily AI budget is used up. Try again after 00:00 UTC.';
  end if;

  insert into public.ai_credit_ledger (user_id, kind, neurons_reserved, expires_at, created_at)
  values (p_user_id, 'attempt', p_reserve_neurons, v_now + c_settle_timeout, v_now)
  returning id into v_id;

  return query
    select v_id, b.credits_left from public.ai_credit_balance(p_user_id, v_now) b;
end;
$$;

-- p_now is for tests only, as above
create or replace function public.settle_ai_credit_at(
  p_reservation_id uuid,
  p_spend_credit boolean,
  p_neurons_used numeric,
  p_now timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_now timestamptz;
begin
  if p_spend_credit is null
     or not coalesce(p_neurons_used >= 0 and p_neurons_used < 'infinity'::numeric, p_neurons_used is null) then
    raise exception 'invalid_argument'
      using errcode = '22023', hint = 'Neurons used must be zero or more, or null when unknown.';
  end if;

  select l.user_id into v_user_id
    from public.ai_credit_ledger l
   where l.id = p_reservation_id and l.kind = 'attempt';
  if not found then
    raise exception 'reservation_not_found' using errcode = 'PT404';
  end if;

  -- The same lock as a reservation, so a credit that came back cannot be spent twice
  perform pg_advisory_xact_lock(hashtextextended('ai_credit:' || coalesce(v_user_id::text, ''), 0));
  v_now := coalesce(p_now, clock_timestamp());

  -- A late settle records the Neurons, but the credit that came back stays with the Host
  update public.ai_credit_ledger
     set neurons_used = p_neurons_used,
         credit_spent = p_spend_credit and expires_at > v_now,
         settled_at = v_now
   where id = p_reservation_id
     and settled_at is null;

  return (select b.credits_left from public.ai_credit_balance(v_user_id, v_now) b);
end;
$$;

create or replace function public.reserve_ai_credit(
  p_user_id uuid,
  p_reserve_neurons numeric,
  p_daily_neuron_budget numeric
)
returns table (reservation_id uuid, credits_left integer)
language sql
security definer
set search_path = public
as $$
  select * from public.reserve_ai_credit_at(p_user_id, p_reserve_neurons, p_daily_neuron_budget, null);
$$;

-- Leave p_neurons_used out when the usage is unknown: the reservation then stays counted
create or replace function public.settle_ai_credit(
  p_reservation_id uuid,
  p_spend_credit boolean,
  p_neurons_used numeric default null
)
returns integer
language sql
security definer
set search_path = public
as $$
  select public.settle_ai_credit_at(p_reservation_id, p_spend_credit, p_neurons_used, null);
$$;

create or replace function public.my_ai_credits()
returns table (credits_left integer, monthly_total integer, granted_left integer, reset_date date)
language sql
stable
security definer
set search_path = public
as $$
  select * from public.ai_credit_balance(auth.uid(), now())
   where exists (
     select 1 from public.studios s
      where s.owner_id = auth.uid() and s.verification_status = 'approved'
   );
$$;

revoke all on function public.ai_credit_balance(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.reserve_ai_credit_at(uuid, numeric, numeric, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.settle_ai_credit_at(uuid, boolean, numeric, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.reserve_ai_credit(uuid, numeric, numeric) from public, anon, authenticated;
revoke all on function public.settle_ai_credit(uuid, boolean, numeric) from public, anon, authenticated;
grant execute on function public.reserve_ai_credit(uuid, numeric, numeric) to service_role;
grant execute on function public.settle_ai_credit(uuid, boolean, numeric) to service_role;
revoke all on function public.my_ai_credits() from public, anon;
grant execute on function public.my_ai_credits() to authenticated;
