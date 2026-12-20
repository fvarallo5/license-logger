-- Money totals come from the server and only for pay callers of that school (F09).
begin;
\ir 00_helpers.psql
select no_plan();

-- Owner of Green Light: seed has $200.00 + $80.00 open, and one $250.00 payment in September 2026.
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select results_eq(
  $$ select outstanding_cents, collected_cents
       from public.invoice_money_totals('10000000-0000-4000-8000-000000000001', '2026-09-01', '2026-09-30') $$,
  $$ values (28000::bigint, 25000::bigint) $$,
  'owner sees outstanding and collected in whole cents');
select results_eq(
  $$ select collected_cents
       from public.invoice_money_totals('10000000-0000-4000-8000-000000000001', '2026-10-01', '2026-10-31') $$,
  $$ values (0::bigint) $$,
  'a month with no payments collects zero');
select is(
  public.instructor_pay_total_cents('10000000-0000-4000-8000-000000000001', '2026-01-01', '2026-12-31'),
  (select coalesce(sum(c.amount_cents), 0)::bigint
     from public.compute_instructor_pay_cents('10000000-0000-4000-8000-000000000001', '2026-01-01', '2026-12-31') c),
  'pay total equals the sum of the instructor rows');
select throws_ok(
  $$ select * from public.invoice_money_totals('10000000-0000-4000-8000-000000000002', '2026-09-01', '2026-09-30') $$,
  'P0001', 'Not allowed', 'owner cannot read another school''s money totals');
select throws_ok(
  $$ select public.instructor_pay_total_cents('10000000-0000-4000-8000-000000000002', '2026-01-01', '2026-12-31') $$,
  'P0001', 'Not allowed', 'owner cannot read another school''s pay total');
reset role;

-- Front desk without pay access, and an instructor, get nothing.
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select * from public.invoice_money_totals('10000000-0000-4000-8000-000000000001', '2026-09-01', '2026-09-30') $$,
  'P0001', 'Not allowed', 'front desk without pay access cannot read totals');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select public.instructor_pay_total_cents('10000000-0000-4000-8000-000000000001', '2026-01-01', '2026-12-31') $$,
  'P0001', 'Not allowed', 'instructor cannot read the pay total');
reset role;

-- Owner of the other school cannot read Green Light.
select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(
  $$ select * from public.invoice_money_totals('10000000-0000-4000-8000-000000000001', '2026-09-01', '2026-09-30') $$,
  'P0001', 'Not allowed', 'another school''s owner cannot read Green Light totals');
reset role;

set local role anon;
select throws_ok(
  $$ select * from public.invoice_money_totals('10000000-0000-4000-8000-000000000001', '2026-09-01', '2026-09-30') $$,
  '42501', 'permission denied for function invoice_money_totals', 'anon cannot read invoice totals');
select throws_ok(
  $$ select public.instructor_pay_total_cents('10000000-0000-4000-8000-000000000001', '2026-01-01', '2026-12-31') $$,
  '42501', 'permission denied for function instructor_pay_total_cents', 'anon cannot read the pay total');
reset role;

select * from finish();
rollback;
