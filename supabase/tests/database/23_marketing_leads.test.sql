-- Marketing leads are closed to the desk and the family page.
-- Only service_role, which the Edge Function uses, can write them.
begin;
\ir 00_helpers.psql
select no_plan();

select ok(
  (
    select c.relrowsecurity and c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'marketing_leads'
  ),
  'marketing_leads has RLS enabled and forced'
);

select ok(
  (
    select c.relrowsecurity and c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'marketing_lead_attempts'
  ),
  'marketing_lead_attempts has RLS enabled and forced'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'marketing_leads'),
  0,
  'marketing_leads has no policies'
);

select ok(
  not has_table_privilege('anon', 'public.marketing_leads', 'select')
  and not has_table_privilege('anon', 'public.marketing_leads', 'insert')
  and not has_table_privilege('anon', 'public.marketing_leads', 'update')
  and not has_table_privilege('anon', 'public.marketing_leads', 'delete'),
  'anon has no privileges on marketing_leads'
);

select ok(
  not has_table_privilege('authenticated', 'public.marketing_leads', 'select')
  and not has_table_privilege('authenticated', 'public.marketing_leads', 'insert')
  and not has_table_privilege('authenticated', 'public.marketing_leads', 'update')
  and not has_table_privilege('authenticated', 'public.marketing_leads', 'delete'),
  'authenticated has no privileges on marketing_leads'
);

select ok(
  has_table_privilege('service_role', 'public.marketing_leads', 'select')
  and has_table_privilege('service_role', 'public.marketing_leads', 'insert')
  and has_table_privilege('service_role', 'public.marketing_leads', 'update'),
  'service_role can read and write marketing_leads'
);

select ok(
  not has_table_privilege('anon', 'private.marketing_lead_attempts', 'select')
  and not has_table_privilege('authenticated', 'private.marketing_lead_attempts', 'select')
  and not has_table_privilege('anon', 'private.marketing_lead_attempts', 'insert')
  and not has_table_privilege('authenticated', 'private.marketing_lead_attempts', 'insert'),
  'app roles cannot touch marketing_lead_attempts'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.marketing_lead_rate_check(text,text,integer,interval)',
    'execute'
  )
  and not has_function_privilege(
    'authenticated',
    'public.marketing_lead_rate_check(text,text,integer,interval)',
    'execute'
  )
  and has_function_privilege(
    'service_role',
    'public.marketing_lead_rate_check(text,text,integer,interval)',
    'execute'
  ),
  'only service_role can execute marketing_lead_rate_check'
);

set local role anon;
select throws_ok(
  $$ select * from public.marketing_leads $$,
  '42501',
  null,
  'anon cannot select marketing leads'
);
select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email)
     values ('licenselogger', 'student_waitlist', 'a@b.co') $$,
  '42501',
  null,
  'anon cannot insert marketing leads'
);
select throws_ok(
  $$ update public.marketing_leads set notes = 'x' $$,
  '42501',
  null,
  'anon cannot update marketing leads'
);
select throws_ok(
  $$ delete from public.marketing_leads $$,
  '42501',
  null,
  'anon cannot delete marketing leads'
);
select throws_ok(
  $$ select public.marketing_lead_rate_check(
       'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
       'licenselogger',
       5,
       interval '10 minutes'
     ) $$,
  '42501',
  null,
  'anon cannot rate-check'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(
  $$ select * from public.marketing_leads $$,
  '42501',
  null,
  'a school owner cannot select marketing leads'
);
select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email)
     values ('licenselogger', 'student_waitlist', 'a@b.co') $$,
  '42501',
  null,
  'a school owner cannot insert marketing leads'
);
select throws_ok(
  $$ update public.marketing_leads set notes = 'x' $$,
  '42501',
  null,
  'a school owner cannot update marketing leads'
);
select throws_ok(
  $$ delete from public.marketing_leads $$,
  '42501',
  null,
  'a school owner cannot delete marketing leads'
);
select throws_ok(
  $$ select public.marketing_lead_rate_check(
       'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
       'licenselogger',
       5,
       interval '10 minutes'
     ) $$,
  '42501',
  null,
  'a school owner cannot rate-check'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000023');
set local role authenticated;
select throws_ok(
  $$ select * from public.marketing_leads $$,
  '42501',
  null,
  'a family user cannot select marketing leads'
);
select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email)
     values ('licenselogger', 'student_waitlist', 'a@b.co') $$,
  '42501',
  null,
  'a family user cannot insert marketing leads'
);
select throws_ok(
  $$ update public.marketing_leads set notes = 'x' $$,
  '42501',
  null,
  'a family user cannot update marketing leads'
);
select throws_ok(
  $$ delete from public.marketing_leads $$,
  '42501',
  null,
  'a family user cannot delete marketing leads'
);
reset role;

set local role service_role;
select lives_ok(
  $$ insert into public.marketing_leads (site, kind, email, name)
     values ('licenselogger', 'student_waitlist', 'svc-lead@example.com', 'Nia') $$,
  'service_role can insert a lead'
);
select is(
  (select count(*)::int from public.marketing_leads where email = 'svc-lead@example.com'),
  1,
  'service_role can select the lead'
);
reset role;

select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email)
     values ('licenselogger', 'student_waitlist', 'not-an-email') $$,
  '23514',
  null,
  'a bad email is rejected'
);
select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email, name)
     values ('licenselogger', 'student_waitlist', 'long@example.com', repeat('n', 201)) $$,
  '23514',
  null,
  'an over-long name is rejected'
);
select throws_ok(
  $$ insert into public.marketing_leads (site, kind, email)
     values ('licenselogger', 'Bad Kind', 'ok@example.com') $$,
  '23514',
  null,
  'a bad kind slug is rejected'
);

set local role service_role;
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'attempt 1 of 5 is allowed'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'attempt 2 of 5 is allowed'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'attempt 3 of 5 is allowed'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'attempt 4 of 5 is allowed'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'attempt 5 of 5 is allowed'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  true,
  'attempt 6 trips the limit of 5'
);
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'other-site', 5, interval '10 minutes'
  ),
  false,
  'a different site has its own limit'
);
reset role;

select is(
  (
    select count(*)::int
    from private.marketing_lead_attempts
    where ip_hash = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
      and site = 'licenselogger'
  ),
  6,
  'the six attempts were recorded'
);

update private.marketing_lead_attempts
   set at = now() - interval '11 minutes'
 where ip_hash = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
   and site = 'licenselogger';

set local role service_role;
select is(
  public.marketing_lead_rate_check(
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    'licenselogger', 5, interval '10 minutes'
  ),
  false,
  'the limit resets after the window'
);
reset role;

select is(
  (
    select count(*)::int
    from private.marketing_lead_attempts
    where ip_hash = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
      and site = 'licenselogger'
  ),
  1,
  'rows older than the window were deleted'
);

select * from finish();
rollback;
