-- Whole cents: backfill matches the seed, a cent payment reduces the balance, and
-- every numeric money column has a bigint partner.
begin;
\ir 00_helpers.psql
select no_plan();

-- Green Light seed invoice GL-1001 is $450.00 total, $200.00 balance, $250.00 paid.
select is(
  (select total_cents from public.invoices where id = '61000000-0000-4000-8000-000000000001'),
  45000::bigint,
  'seed GL-1001 total backfilled to 45000 cents'
);
select is(
  (select balance_cents from public.invoices where id = '61000000-0000-4000-8000-000000000001'),
  20000::bigint,
  'seed GL-1001 balance backfilled to 20000 cents'
);
select is(
  (select amount_cents from public.invoice_lines where invoice_id = '61000000-0000-4000-8000-000000000001'),
  45000::bigint,
  'seed invoice line amount backfilled to 45000 cents'
);
select is(
  (select unit_price_cents from public.invoice_lines where invoice_id = '61000000-0000-4000-8000-000000000001'),
  45000::bigint,
  'seed invoice line unit price backfilled to 45000 cents'
);
select is(
  (select amount_cents from public.payments where id = '62000000-0000-4000-8000-000000000001'),
  25000::bigint,
  'seed payment backfilled to 25000 cents'
);
select is(
  (select balance_cents from public.invoices where id = '61000000-0000-4000-8000-000000000002'),
  8000::bigint,
  'seed overdue invoice backfilled to 8000 cents'
);

select is(
  (select count(*)::int from public.invoices i
    where i.total_cents is distinct from round(i.total * 100)::bigint
       or i.balance_cents is distinct from round(i.balance * 100)::bigint
       or i.subtotal_cents is distinct from round(i.subtotal * 100)::bigint
       or i.tax_cents is distinct from round(i.tax * 100)::bigint),
  0,
  'every invoice dollar amount matches its cents partner'
);
select is(
  (select count(*)::int from public.payments p
    where p.amount_cents is distinct from round(p.amount * 100)::bigint),
  0,
  'every payment dollar amount matches its cents partner'
);
select is(
  (select count(*)::int from public.invoice_lines l
    where l.amount_cents is distinct from round(l.amount * 100)::bigint
       or l.unit_price_cents is distinct from round(l.unit_price * 100)::bigint),
  0,
  'every invoice line dollar amount matches its cents partner'
);
select is(
  (select count(*)::int from public.students s
    where s.balance_cents is distinct from round(s.balance * 100)::bigint),
  0,
  'every student balance matches its cents partner'
);
select is(
  (select count(*)::int from public.package_catalog c
    where c.price_cents is distinct from round(c.price * 100)::bigint),
  0,
  'every package price matches its cents partner'
);

-- Numeric scale-2 columns that are not money. A new money column fails this test.
select is(
  (select coalesce(string_agg(table_name || '.' || column_name, ', ' order by table_name, column_name), '')
     from information_schema.columns c
    where c.table_schema = 'public'
      and c.data_type = 'numeric'
      and c.numeric_scale = 2
      and c.column_name not in ('distance_miles', 'instructor_multiplier', 'hours', 'quantity')
      and not exists (
        select 1
          from information_schema.columns p
         where p.table_schema = c.table_schema
           and p.table_name = c.table_name
           and p.column_name = c.column_name || '_cents'
           and p.data_type = 'bigint'
      )),
  '',
  'no money numeric column lacks a bigint _cents partner'
);

-- Desk still writes dollars. The trigger fills cents, and the other way too.
update public.package_catalog
   set price = 19.99
 where school_id = '10000000-0000-4000-8000-000000000001'
   and name = '6-hour BTW';
select is(
  (select price_cents from public.package_catalog
    where school_id = '10000000-0000-4000-8000-000000000001' and name = '6-hour BTW'),
  1999::bigint,
  'writing 19.99 dollars stores 1999 cents'
);
update public.package_catalog
   set price_cents = 2000
 where school_id = '10000000-0000-4000-8000-000000000001'
   and name = '6-hour BTW';
select is(
  (select price from public.package_catalog
    where school_id = '10000000-0000-4000-8000-000000000001' and name = '6-hour BTW'),
  20.00::numeric,
  'writing 2000 cents stores 20.00 dollars'
);

insert into public.invoices (
  id, school_id, customer_id, student_id, doc_number, txn_date, due_date,
  subtotal, tax, total, balance, status
) values (
  '61000000-0000-4000-8000-000000000099',
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'GL-CENTS', current_date, current_date,
  550.00, 0, 550.00, 550.00, 'open'
);
select is(
  (select total_cents from public.invoices where id = '61000000-0000-4000-8000-000000000099'),
  55000::bigint,
  'a 550.00 dollar invoice is 55000 cents'
);

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  $$ select public.record_invoice_payment(
       '10000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       '61000000-0000-4000-8000-000000000099',
       '20000000-0000-4000-8000-000000000001',
       12345::bigint,
       'cash',
       'cents',
       current_date
     ) $$,
  'owner records 12345 cents'
);
select is(
  (select balance_cents from public.invoices where id = '61000000-0000-4000-8000-000000000099'),
  42655::bigint,
  '12345 cents on a 55000-cent invoice leaves 42655'
);
select is(
  (select balance from public.invoices where id = '61000000-0000-4000-8000-000000000099'),
  426.55::numeric,
  'dollar balance stayed in step at 426.55'
);
select is(
  (select amount_cents from public.payments where invoice_id = '61000000-0000-4000-8000-000000000099'),
  12345::bigint,
  'the payment row stores 12345 cents'
);
select is(
  (select amount from public.payments where invoice_id = '61000000-0000-4000-8000-000000000099'),
  123.45::numeric,
  'the payment dollar amount is 123.45'
);

-- The old dollar signature still works for the current desk.
select lives_ok(
  $$ select public.record_invoice_payment(
       '10000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       '61000000-0000-4000-8000-000000000099',
       '20000000-0000-4000-8000-000000000001',
       1.00::numeric,
       'cash',
       'dollars',
       current_date
     ) $$,
  'deprecated dollar wrapper accepts 1.00'
);
select is(
  (select balance_cents from public.invoices where id = '61000000-0000-4000-8000-000000000099'),
  42555::bigint,
  'a 1.00 dollar payment subtracts 100 cents'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok(
  $$ select public.record_invoice_payment(
       '10000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       '61000000-0000-4000-8000-000000000099',
       '20000000-0000-4000-8000-000000000001',
       100::bigint
     ) $$,
  'P0001', null, 'front desk without pay cannot record cents'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031');
set local role authenticated;
select throws_ok(
  $$ select public.record_invoice_payment(
       '10000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       '61000000-0000-4000-8000-000000000099',
       '20000000-0000-4000-8000-000000000001',
       100::bigint
     ) $$,
  'P0001', null, 'another school cannot record a payment here'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select public.record_invoice_payment(
       '10000000-0000-4000-8000-000000000001',
       '60000000-0000-4000-8000-000000000001',
       '61000000-0000-4000-8000-000000000099',
       '20000000-0000-4000-8000-000000000001',
       100::bigint
     ) $$,
  '42501', null, 'anon cannot record a cent payment'
);
select throws_ok(
  $$ select * from public.compute_instructor_pay_cents(
       '10000000-0000-4000-8000-000000000001', current_date, current_date) $$,
  '42501', null, 'anon cannot compute pay in cents'
);
select throws_ok(
  $$ select public.member_hourly_rate_cents(
       '10000000-0000-4000-8000-000000000001',
       '00000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'anon cannot read an hourly rate in cents'
);
reset role;

-- Table select used to cover these columns. The column list leaves both out.
select ok(
  not has_column_privilege('authenticated', 'public.school_members', 'hourly_rate_cents', 'select'),
  'authenticated has no select on hourly_rate_cents'
);
select ok(
  not has_column_privilege('authenticated', 'public.school_members', 'hourly_rate', 'select'),
  'authenticated has no select on hourly_rate'
);

select pg_temp.login('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select throws_ok(
  $$ select hourly_rate_cents from public.school_members $$,
  '42501', null, 'front desk cannot read hourly_rate_cents'
);
select throws_ok(
  $$ select hourly_rate from public.school_members $$,
  '42501', null, 'front desk cannot read hourly_rate'
);
select lives_ok(
  $$ select role from public.school_members $$,
  'front desk can still read the other school_members columns'
);
reset role;

-- One taught hour at 2800 cents. The trigger keeps the dollar column in step.
update public.school_members
   set hourly_rate_cents = 2800
 where school_id = '10000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000002';
insert into public.lessons (
  id, school_id, student_id, instructor_id, start_at, end_at, status
) values (
  '50000000-0000-4000-8000-000000000099',
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  timestamptz '2026-12-01 18:00:00+00',
  timestamptz '2026-12-01 19:00:00+00',
  'taught'
);

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select is(
  public.member_hourly_rate_cents(
    '10000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002'),
  2800::bigint,
  'pay owner reads the seeded hourly rate in cents'
);
select is(
  (select rate_cents from public.compute_instructor_pay_cents(
     '10000000-0000-4000-8000-000000000001', date '2026-12-01', date '2026-12-01')
    where instructor_id = '00000000-0000-4000-8000-000000000002'),
  2800::bigint,
  'pay owner gets 2800 rate cents for the taught lesson'
);
select is(
  (select amount_cents from public.compute_instructor_pay_cents(
     '10000000-0000-4000-8000-000000000001', date '2026-12-01', date '2026-12-01')
    where instructor_id = '00000000-0000-4000-8000-000000000002'),
  2800::bigint,
  'one taught hour at 2800 cents is 2800 cents'
);
select is(
  public.member_hourly_rate(
    '10000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002'),
  (select 2800::numeric / 100),
  'dollar rate wrapper divides the cents by 100'
);
select is(
  (select rate from public.compute_instructor_pay(
     '10000000-0000-4000-8000-000000000001', date '2026-12-01', date '2026-12-01')
    where instructor_id = '00000000-0000-4000-8000-000000000002'),
  (select 2800::numeric / 100),
  'dollar pay wrapper divides rate cents by 100'
);
select is(
  (select amount from public.compute_instructor_pay(
     '10000000-0000-4000-8000-000000000001', date '2026-12-01', date '2026-12-01')
    where instructor_id = '00000000-0000-4000-8000-000000000002'),
  (select 2800::numeric / 100),
  'dollar pay wrapper divides amount cents by 100'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031');
set local role authenticated;
select throws_ok(
  $$ select * from public.compute_instructor_pay_cents(
       '10000000-0000-4000-8000-000000000001', date '2026-12-01', date '2026-12-01') $$,
  'P0001', null, 'another school cannot compute pay in cents'
);
select ok(
  public.member_hourly_rate_cents(
    '10000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002') is null,
  'another school reads a null hourly rate in cents'
);
reset role;

select * from finish();
rollback;
