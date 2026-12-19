-- Sync now is managers only, once per school per 5 minutes (A07, B07).
begin;
\ir 00_helpers.psql
select no_plan();

-- No connection yet.
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  'P0002', 'Connect QuickBooks before requesting a sync.',
  'owner cannot sync before QuickBooks is connected');
reset role;

set local role anon;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '42501', 'permission denied for function qbo_request_sync',
  'anon cannot request a sync');
reset role;

set local role service_role;
select lives_ok($$ select svc_qbo_store_tokens('10000000-0000-4000-8000-000000000001', '9130000000000007',
                    'fake-access-token', 'fake-refresh-token', 3600, 8640000,
                    '00000000-0000-4000-8000-000000000001', 'sandbox', 'Green Light Driving LLC') $$,
                 'connection stored for sync tests');
reset role;

-- Known QuickBooks ids, plus one push that is still backing off.
update public.billing_customers
   set qbo_customer_id = '58'
 where id = '60000000-0000-4000-8000-000000000001';
update public.invoices
   set qbo_invoice_id = '145'
 where id = '61000000-0000-4000-8000-000000000001';
update public.payments
   set qbo_payment_id = '77'
 where id = '62000000-0000-4000-8000-000000000001';
insert into private.qbo_sync_jobs (school_id, direction, entity, local_id, status, attempts, next_attempt_at)
values ('10000000-0000-4000-8000-000000000001', 'push', 'invoice',
        '61000000-0000-4000-8000-000000000001', 'failed', 3, now() + interval '1 day');

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '42501', 'Only an owner or admin can sync QuickBooks',
  'instructor cannot request a sync');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '42501', 'Only an owner or admin can sync QuickBooks',
  'front desk cannot request a sync');
reset role;

update public.school_members
   set access = access || '{"pay": true}'::jsonb
 where school_id = '10000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000003';
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '42501', 'Only an owner or admin can sync QuickBooks',
  'front desk with Pay still cannot request a sync');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '42501', 'Only an owner or admin can sync QuickBooks',
  'another school owner cannot request a sync');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  qbo_request_sync('10000000-0000-4000-8000-000000000001'),
  4,
  'owner queues three pulls and the waiting push');
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '54000', 'A sync was already requested for this school. Wait 5 minutes, then try again.',
  'a second sync inside 5 minutes is refused');
reset role;

select ok(
  (select next_attempt_at <= now() and attempts = 3 and status = 'failed'
     from private.qbo_sync_jobs
    where school_id = '10000000-0000-4000-8000-000000000001'
      and direction = 'push'),
  'the backing-off push is due now and its attempt count stays');
select is(
  (select count(*)::int from private.qbo_sync_jobs
    where school_id = '10000000-0000-4000-8000-000000000001'
      and direction = 'pull' and status = 'queued'),
  3,
  'pull queued for the customer, the invoice and the payment');
select is(
  (select count(*)::int from private.qbo_sync_jobs
    where school_id = '10000000-0000-4000-8000-000000000002'),
  0,
  'the other school gets no jobs');

-- Still inside the window, just closer to the end.
update public.qbo_connections
   set manual_sync_requested_at = now() - interval '4 minutes'
 where school_id = '10000000-0000-4000-8000-000000000001';
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select qbo_request_sync('10000000-0000-4000-8000-000000000001') $$,
  '54000', 'A sync was already requested for this school. Wait 5 minutes, then try again.',
  'four minutes is still too soon');
reset role;

update public.qbo_connections
   set manual_sync_requested_at = now() - interval '6 minutes',
       last_sync_at = timestamptz '2026-12-01 15:04:00+00'
 where school_id = '10000000-0000-4000-8000-000000000001';
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  qbo_request_sync('10000000-0000-4000-8000-000000000001'),
  4,
  'six minutes later the same school can sync again');
reset role;

update private.qbo_sync_jobs
   set status = 'failed', last_error = 'HTTP 503', updated_at = timestamptz '2026-12-02 12:00:00+00'
 where school_id = '10000000-0000-4000-8000-000000000001'
   and direction = 'push';

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  (select last_sync_at from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  timestamptz '2026-12-01 15:04:00+00',
  'status returns the last success time');
select is(
  (select last_error from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  'QuickBooks could not finish the last sync. It will try again.',
  'status returns the last error in plain words');
select ok(
  (select last_error !~ 'HTTP' from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  'the plain error hides the HTTP code');
select is(
  (select pending from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  4,
  'pending counts queued and failed jobs');
select is(
  (select queued from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  3,
  'queued stays the queued count the desk already shows');
reset role;

update private.qbo_sync_jobs
   set last_error = null
 where school_id = '10000000-0000-4000-8000-000000000001';
update public.qbo_connections
   set status = 'needs_reauth',
       last_error = 'QuickBooks not connected / needs reconnect'
 where school_id = '10000000-0000-4000-8000-000000000001';
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  (select last_error from qbo_sync_status('10000000-0000-4000-8000-000000000001')),
  'QuickBooks needs to be connected again before the next sync.',
  'a reconnect error is also plain words');
reset role;

select * from finish();
rollback;
