-- Upcoming school lessons for a parent or the student. Other schools see nothing.
begin;
\ir 00_helpers.psql
select no_plan();

insert into lessons (
  id, school_id, student_id, instructor_id, start_at, end_at, kind, status, meet, topic, pickup
) values
  ('50000000-0000-4000-8000-000000000091', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
   now() + interval '2 days', now() + interval '2 days 1 hour',
   'btw', 'booked', 'lot', 'Highway merge', 'Green Light lot'),
  ('50000000-0000-4000-8000-000000000092', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
   now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
   'btw', 'booked', 'lot', 'Old lesson', ''),
  ('50000000-0000-4000-8000-000000000093', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
   now() + interval '4 days', now() + interval '4 days 1 hour',
   'btw', 'cancelled', 'lot', 'Called off', ''),
  ('50000000-0000-4000-8000-000000000094', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002',
   now() + interval '5 days', now() + interval '5 days 1 hour',
   'blocked', 'booked', 'lot', 'Blocked time', ''),
  ('50000000-0000-4000-8000-000000000095', '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
   now() + interval '1 day', now() + interval '1 day 1 hour',
   'btw', 'confirmed', 'pickup', 'Lane changes', 'Home');

select pg_temp.login('00000000-0000-4000-8000-000000000023'); set local role authenticated;
select is(
  (select count(*)::int from my_upcoming_lessons('20000000-0000-4000-8000-000000000006')),
  1,
  'Pat sees Quinn''s one upcoming lesson'
);
select is(
  (select topic from my_upcoming_lessons('20000000-0000-4000-8000-000000000006')),
  'Highway merge',
  'the upcoming lesson is the future booked one'
);
select is(
  (select instructor_name from my_upcoming_lessons('20000000-0000-4000-8000-000000000006')),
  'Jordan Hale',
  'the instructor name comes from the profile'
);
select is(
  (select timezone from my_upcoming_lessons('20000000-0000-4000-8000-000000000006')),
  'America/Chicago',
  'the school time zone is included'
);
select throws_ok(
  $$ select * from my_upcoming_lessons('20000000-0000-4000-8000-000000000001') $$,
  'P0002', null,
  'Pat cannot list Maya''s lessons'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select is(
  (select topic from my_upcoming_lessons('20000000-0000-4000-8000-000000000001')),
  'Lane changes',
  'Maya sees her own upcoming lesson'
);
select throws_ok(
  $$ select * from my_upcoming_lessons('20000000-0000-4000-8000-000000000006') $$,
  'P0002', null,
  'Maya cannot list Quinn''s lessons'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is(
  (select count(*)::int from my_upcoming_lessons('20000000-0000-4000-8000-000000000001')),
  1,
  'Ana sees Maya''s upcoming lesson'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(
  $$ select * from my_upcoming_lessons('20000000-0000-4000-8000-000000000006') $$,
  'P0002', null,
  'another school cannot list Quinn''s lessons'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select * from my_upcoming_lessons('20000000-0000-4000-8000-000000000006') $$,
  '42501', null,
  'anon cannot list lessons'
);
reset role;

select ok(
  not has_function_privilege('anon', 'public.my_upcoming_lessons(uuid)', 'execute'),
  'anon has no execute on my_upcoming_lessons'
);
select ok(
  has_function_privilege('authenticated', 'public.my_upcoming_lessons(uuid)', 'execute'),
  'authenticated can execute my_upcoming_lessons'
);

select * from finish();
rollback;
