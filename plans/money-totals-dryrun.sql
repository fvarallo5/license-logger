-- Dry run: money totals (20261220140000_money_totals.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.invoice_money_totals(uuid, date, date),
--   public.instructor_pay_total_cents(uuid, date, date).
-- Drops: nothing.
-- Grants: execute to authenticated only; revoked from public and anon.

begin;

create or replace function public.invoice_money_totals(
  p_school_id uuid,
  p_month_start date,
  p_month_end date
) returns table (outstanding_cents bigint, collected_cents bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_school_id not in (select private.pay_school_ids()) then
    raise exception 'Not allowed';
  end if;
  return query
  select
    coalesce((
      select sum(i.balance_cents)::bigint
        from public.invoices i
       where i.school_id = p_school_id
         and i.status in ('open', 'partially_paid')
    ), 0::bigint),
    coalesce((
      select sum(p.amount_cents)::bigint
        from public.payments p
       where p.school_id = p_school_id
         and p.received_on >= p_month_start
         and p.received_on <= p_month_end
    ), 0::bigint);
end;
$$;

revoke all on function public.invoice_money_totals(uuid, date, date) from public, anon;
grant execute on function public.invoice_money_totals(uuid, date, date) to authenticated;

comment on function public.invoice_money_totals(uuid, date, date) is
  'Outstanding balance on open and partly paid invoices, and payments received in the date range, in whole cents. Pay callers only.';

create or replace function public.instructor_pay_total_cents(
  p_school_id uuid,
  p_period_start date,
  p_period_end date
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_school_id not in (select private.pay_school_ids()) then
    raise exception 'Not allowed';
  end if;
  return coalesce((
    select sum(c.amount_cents)::bigint
      from public.compute_instructor_pay_cents(p_school_id, p_period_start, p_period_end) c
  ), 0::bigint);
end;
$$;

revoke all on function public.instructor_pay_total_cents(uuid, date, date) from public, anon;
grant execute on function public.instructor_pay_total_cents(uuid, date, date) to authenticated;

comment on function public.instructor_pay_total_cents(uuid, date, date) is
  'Sum of every instructor amount_cents for the period, from compute_instructor_pay_cents. Pay callers only.';

-- Result: both functions exist, run as definer with an empty search_path.
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as definer, p.proconfig as config
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('invoice_money_totals', 'instructor_pay_total_cents')
 order by p.proname;

-- Result: anon cannot run them, authenticated can.
select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_run,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_run
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('invoice_money_totals', 'instructor_pay_total_cents')
 order by p.proname;

rollback;
