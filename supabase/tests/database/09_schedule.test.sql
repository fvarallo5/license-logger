-- Schedule role matrix. Live select policy: desk (owner, admin, front desk) or the instructor.
-- Writes go through the security-definer RPCs. Seed ids: supabase/seed.sql.
begin;
\ir 00_helpers.psql
select no_plan();

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-4000-8000-000000000061',
  'authenticated', 'authenticated', 'alex@greenlight.example',
  extensions.crypt('LocalOnly-Password1', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', 'Alex Nguyen'),
  now(), now()
);

insert into public.school_members (school_id, user_id, role, access) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000041', 'admin',
   private.school_normalize_access('admin', '{}')),
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', 'instructor',
   private.school_normalize_access('instructor', '{}'));

insert into public.cars (id, school_id, name, plate) values
  ('12000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Blue Fit', 'LRN-2202');

-- ---------- read ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is((select count(*)::int from lessons), 6, 'owner reads the school lessons');
select is(
  (select count(*)::int from school_schedule('10000000-0000-4000-8000-000000000001', '2026-01-01', '2027-01-01')),
  (select count(*)::int from lessons
    where start_at < '2027-01-01' and end_at > '2026-01-01'),
  'owner schedule RPC returns the school lessons in range'
);
select is((select count(*)::int from school_schedule('10000000-0000-4000-8000-000000000002', '2026-01-01', '2027-01-01')), 0, 'owner schedule RPC returns nothing for the other school');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select is((select count(*)::int from lessons), 6, 'admin reads the school lessons');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select is((select count(*)::int from lessons), 6, 'front desk reads the school lessons');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select is((select count(*)::int from lessons), 4, 'instructor reads own lessons');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is((select count(*)::int from lessons), 0, 'family reads no lessons');
select is((select count(*)::int from reservations), 0, 'family reads no reservations');
select is((select count(*)::int from slot_templates), 0, 'family reads no slot templates');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select is((select count(*)::int from lessons), 0, 'other school owner reads no Green Light lessons');
reset role;

select pg_temp.logout(); set local role anon;
select throws_ok($$ select * from lessons $$, '42501', null, 'anon cannot read lessons');
select throws_ok($$ select * from reservations $$, '42501', null, 'anon cannot read reservations');
select throws_ok($$ select * from slot_templates $$, '42501', null, 'anon cannot read slot templates');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-01 15:00+00', '2027-04-01 16:00+00') $$,
                 '42501', null, 'anon cannot book');
reset role;

-- ---------- book ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-02 15:00+00', '2027-04-02 16:00+00') $$, 'owner can book');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000031', '2027-04-02 15:00+00', '2027-04-02 16:00+00') $$,
                 'P0001', null, 'owner cannot book the other school');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-03 15:00+00', '2027-04-03 16:00+00') $$,
                 'P0001', null, 'other school owner cannot book Green Light');
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000031', '2027-04-03 15:00+00', '2027-04-03 16:00+00') $$, 'other school owner can book their own school');
select is((select count(*)::int from lessons), 1, 'other school owner sees only their lesson');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is((select count(*)::int from lessons where school_id = '10000000-0000-4000-8000-000000000002'), 0, 'Green Light owner still sees no Blue Line lesson');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-04 15:00+00', '2027-04-04 16:00+00') $$, 'admin can book');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-05 15:00+00', '2027-04-05 16:00+00') $$, 'front desk can book');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-06 15:00+00', '2027-04-06 16:00+00') $$, 'instructor can book their own time');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-06 17:00+00', '2027-04-06 18:00+00') $$,
                 'P0001', null, 'instructor cannot book another instructor');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-07 15:00+00', '2027-04-07 16:00+00') $$,
                 'P0001', null, 'family cannot book');
reset role;

-- ---------- block ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-08 15:00+00', '2027-04-08 16:00+00', 'Shop') $$, 'owner can block');
select throws_ok($$ select add_block('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000031', '2027-04-08 15:00+00', '2027-04-08 16:00+00') $$,
                 'P0001', null, 'owner cannot block the other school');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-08 17:00+00', '2027-04-08 18:00+00') $$,
                 'P0001', null, 'other school owner cannot block Green Light');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-09 15:00+00', '2027-04-09 16:00+00') $$, 'admin can block');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-10 15:00+00', '2027-04-10 16:00+00') $$, 'front desk can block');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select lives_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-11 15:00+00', '2027-04-11 16:00+00') $$, 'instructor can block their own time');
select throws_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-11 17:00+00', '2027-04-11 18:00+00') $$,
                 'P0001', null, 'instructor cannot block another instructor');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-12 15:00+00', '2027-04-12 16:00+00') $$,
                 'P0001', null, 'family cannot block');
reset role;

-- ---------- mark ----------
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select set_config('ll.jordan_lesson', book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-13 15:00+00', '2027-04-13 16:00+00')::text, true);
select lives_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'taught'), 'instructor can mark their own lesson taught');
select is((select status from lessons where id = current_setting('ll.jordan_lesson')::uuid), 'taught', 'mark_lesson stores taught');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000061'); set local role authenticated;
select set_config('ll.alex_lesson', book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-13 15:00+00', '2027-04-13 16:00+00', 'lot', 'btw', '12000000-0000-4000-8000-000000000002')::text, true);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.alex_lesson'), 'taught'), 'P0001', null, 'instructor cannot mark another instructor''s lesson');
select is((select count(*)::int from lessons where id = current_setting('ll.alex_lesson')::uuid), 0, 'instructor cannot read the other instructor''s lesson');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.alex_lesson'), 'no_show'), 'owner can mark any school lesson');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'booked'), 'admin can mark');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'taught'), 'front desk can mark');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'cancelled'), 'P0001', null, 'family cannot mark');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'cancelled'), 'P0001', null, 'other school owner cannot mark a Green Light lesson');
reset role;

select pg_temp.logout(); set local role anon;
select throws_ok(format('select mark_lesson(%L::uuid, %L)', current_setting('ll.jordan_lesson'), 'taught'), '42501', null, 'anon cannot mark');
reset role;

-- ---------- reassign ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select set_config('ll.move_lesson', book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-14 15:00+00', '2027-04-14 16:00+00')::text, true);
select lives_ok(format('select reassign_lesson(%L::uuid, %L::uuid, null)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000061'), 'owner can reassign');
select is((select instructor_id from lessons where id = current_setting('ll.move_lesson')::uuid), '00000000-0000-4000-8000-000000000061'::uuid, 'lesson moved to the other instructor');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(format('select reassign_lesson(%L::uuid, %L::uuid)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000002'), '42501', null, 'instructor cannot reassign a lesson that is no longer theirs');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok(format('select reassign_lesson(%L::uuid, %L::uuid)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000002'), 'admin can reassign');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok(format('select reassign_lesson(%L::uuid, %L::uuid)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000061'), 'front desk can reassign');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(format('select reassign_lesson(%L::uuid, %L::uuid)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000002'), '42501', null, 'family cannot reassign');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(format('select reassign_lesson(%L::uuid, %L::uuid)', current_setting('ll.move_lesson'), '00000000-0000-4000-8000-000000000031'), '42501', null, 'other school owner cannot reassign a Green Light lesson');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$ select reassign_lesson('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000031') $$, 'P0001', null, 'owner cannot reassign onto an instructor from the other school');
reset role;

-- ---------- request, accept, decline ----------
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select set_config('ll.req_ok', request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-15 15:00+00', '2027-04-15 16:00+00')::text, true);
select set_config('ll.req_no', request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-16 15:00+00', '2027-04-16 16:00+00')::text, true);
select is((select count(*)::int from reservations), 0, 'family still cannot read the requests they created');
select throws_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_ok')), 'P0001', null, 'family cannot accept');
select throws_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_no'), 'No'), 'P0001', null, 'family cannot decline');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_ok')), 'P0001', null, 'other school owner cannot accept');
select throws_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_no'), 'No'), 'P0001', null, 'other school owner cannot decline');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_ok')), 'P0001', null, 'instructor cannot accept another instructor''s request');
select throws_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_no'), '   '), 'P0001', null, 'empty decline reason is refused');
select lives_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_no'), 'Car is in the shop'), 'instructor can decline their own request');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_ok')), 'admin can accept');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select set_config('ll.req_desk', request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', '2027-04-17 15:00+00', '2027-04-17 16:00+00')::text, true);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_desk'), 'Full that day'), 'front desk can decline');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select set_config('ll.req_owner', request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-18 15:00+00', '2027-04-18 16:00+00')::text, true);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_owner')), 'owner can accept');
select is((select count(*)::int from lessons where id = (select lesson_id from reservations where id = current_setting('ll.req_owner')::uuid)), 1, 'accept creates the lesson');
reset role;

select pg_temp.logout(); set local role anon;
select throws_ok(format('select accept_reservation(%L::uuid)', current_setting('ll.req_owner')), '42501', null, 'anon cannot accept');
select throws_ok(format('select decline_reservation(%L::uuid, %L)', current_setting('ll.req_desk'), 'No'), '42501', null, 'anon cannot decline');
reset role;

-- ---------- double booking ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-20 15:00+00', '2027-04-20 16:00+00', 'lot', 'btw', '12000000-0000-4000-8000-000000000001') $$, 'first booking holds the instructor and the car');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', '2027-04-20 15:30+00', '2027-04-20 16:30+00', 'lot', 'btw', '12000000-0000-4000-8000-000000000002') $$,
                 'P0001', null, 'double booking an instructor fails');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000061', '2027-04-20 15:30+00', '2027-04-20 16:30+00', 'lot', 'btw', '12000000-0000-4000-8000-000000000001') $$,
                 'P0001', null, 'double booking a car fails');
select lives_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000061', '2027-04-20 15:30+00', '2027-04-20 16:30+00', 'lot', 'btw', '12000000-0000-4000-8000-000000000002') $$, 'a different instructor and car at the same time is allowed');
select throws_ok($$ select book_lesson('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-20 16:00+00', '2027-04-20 17:00+00', 'lot', 'btw', null, 0, 15) $$,
                 'P0001', null, 'travel time after a lesson still blocks the instructor');
reset role;

-- ---------- direct writes (RLS is the only write barrier) ----------
create or replace function pg_temp.write_count(p_sql text) returns integer
language plpgsql as $$
declare
  n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end;
$$;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select set_config('ll.gl_lessons', (select count(*)::text from lessons), true);
select set_config('ll.gl_reservations', (select count(*)::text from reservations), true);
select set_config('ll.gl_templates', (select count(*)::text from slot_templates), true);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select set_config('ll.bl_lessons', (select count(*)::text from lessons), true);
select set_config('ll.bl_reservations', (select count(*)::text from reservations), true);
select set_config('ll.bl_templates', (select count(*)::text from slot_templates), true);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$ insert into lessons (school_id, instructor_id, start_at, end_at) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-01 15:00+00', '2027-05-01 16:00+00') $$,
                 '42501', null, 'same-school owner cannot insert a lesson');
select throws_ok($$ insert into reservations (school_id, student_id, instructor_id, start_at, end_at) values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-01 15:00+00', '2027-05-01 16:00+00') $$,
                 '42501', null, 'same-school owner cannot insert a reservation');
select throws_ok($$ insert into slot_templates (school_id, instructor_id, name) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Direct write') $$,
                 '42501', null, 'same-school owner cannot insert a slot template');
select is(pg_temp.write_count($$ update lessons set notes = 'hacked' $$), 0, 'same-school update changes 0 lessons');
select is(pg_temp.write_count($$ delete from lessons $$), 0, 'same-school delete changes 0 lessons');
select is(pg_temp.write_count($$ update reservations set note = 'hacked' $$), 0, 'same-school update changes 0 reservations');
select is(pg_temp.write_count($$ delete from reservations $$), 0, 'same-school delete changes 0 reservations');
select is(pg_temp.write_count($$ update slot_templates set note = 'hacked' $$), 0, 'same-school update changes 0 slot templates');
select is(pg_temp.write_count($$ delete from slot_templates $$), 0, 'same-school delete changes 0 slot templates');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok($$ insert into lessons (school_id, instructor_id, start_at, end_at) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-02 15:00+00', '2027-05-02 16:00+00') $$,
                 '42501', null, 'other-school owner cannot insert a lesson');
select throws_ok($$ insert into reservations (school_id, student_id, instructor_id, start_at, end_at) values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-02 15:00+00', '2027-05-02 16:00+00') $$,
                 '42501', null, 'other-school owner cannot insert a reservation');
select throws_ok($$ insert into slot_templates (school_id, instructor_id, name) values ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Other school') $$,
                 '42501', null, 'other-school owner cannot insert a slot template');
select is(pg_temp.write_count($$ update lessons set notes = 'hacked' $$), 0, 'other-school update changes 0 lessons');
select is(pg_temp.write_count($$ delete from lessons $$), 0, 'other-school delete changes 0 lessons');
select is(pg_temp.write_count($$ update reservations set note = 'hacked' $$), 0, 'other-school update changes 0 reservations');
select is(pg_temp.write_count($$ delete from reservations $$), 0, 'other-school delete changes 0 reservations');
select is(pg_temp.write_count($$ update slot_templates set note = 'hacked' $$), 0, 'other-school update changes 0 slot templates');
select is(pg_temp.write_count($$ delete from slot_templates $$), 0, 'other-school delete changes 0 slot templates');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is((select count(*)::int from lessons), current_setting('ll.gl_lessons')::int, 'owner still sees the same lessons after direct writes');
select is((select count(*)::int from reservations), current_setting('ll.gl_reservations')::int, 'owner still sees the same reservations after direct writes');
select is((select count(*)::int from slot_templates), current_setting('ll.gl_templates')::int, 'owner still sees the same slot templates after direct writes');
select is((select count(*)::int from lessons where notes = 'hacked'), 0, 'direct update did not change lesson notes');
select is((select count(*)::int from reservations where note = 'hacked'), 0, 'direct update did not change reservation notes');
select is((select count(*)::int from slot_templates where note = 'hacked'), 0, 'direct update did not change slot template notes');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select is((select count(*)::int from lessons), current_setting('ll.bl_lessons')::int, 'other school owner still sees the same lessons after direct writes');
select is((select count(*)::int from reservations), current_setting('ll.bl_reservations')::int, 'other school owner still sees the same reservations after direct writes');
select is((select count(*)::int from slot_templates), current_setting('ll.bl_templates')::int, 'other school owner still sees the same slot templates after direct writes');
reset role;

-- ---------- add_slot_template ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Owner weekdays') $$, 'owner can add a slot template');
select throws_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000031', 'Other school') $$,
                 'P0001', null, 'owner cannot add a slot template on the other school');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select lives_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', 'Admin weekdays') $$, 'admin can add a slot template');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select lives_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Desk weekdays') $$, 'front desk can add a slot template');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select lives_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'My weekdays') $$, 'instructor can add their own slot template');
select throws_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000061', 'Not mine') $$,
                 'P0001', null, 'instructor cannot add another instructor''s slot template');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Cross school') $$,
                 'P0001', null, 'other school cannot add a Green Light slot template');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Family') $$,
                 'P0001', null, 'family cannot add a slot template');
reset role;

-- ---------- request_slot, other school ----------
select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok($$ select request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-04-19 15:00+00', '2027-04-19 16:00+00') $$,
                 'P0001', null, 'other school cannot request a Green Light slot');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$ select request_slot('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000031', '2027-04-19 17:00+00', '2027-04-19 18:00+00') $$,
                 'P0001', null, 'Green Light owner cannot request a Blue Line slot');
reset role;

-- ---------- anon on the remaining RPCs ----------
select pg_temp.logout(); set local role anon;
select throws_ok($$ select add_block('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-03 15:00+00', '2027-05-03 16:00+00') $$,
                 '42501', null, 'anon cannot block');
select throws_ok($$ select reassign_lesson('50000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002') $$,
                 '42501', null, 'anon cannot reassign');
select throws_ok($$ select add_slot_template('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'Anon') $$,
                 '42501', null, 'anon cannot add a slot template');
select throws_ok($$ select request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2027-05-03 15:00+00', '2027-05-03 16:00+00') $$,
                 '42501', null, 'anon cannot request a slot');
reset role;

-- ---------- private helpers are not callable ----------
select is(
  has_function_privilege('authenticated', 'private.draw_package(uuid,numeric)', 'execute'),
  false,
  'authenticated cannot execute private.draw_package'
);
select is(
  has_function_privilege('authenticated', 'private.schedule_conflict(uuid,uuid,uuid,timestamp with time zone,timestamp with time zone,integer,integer,uuid,uuid)', 'execute'),
  false,
  'authenticated cannot execute private.schedule_conflict'
);
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok($$ select private.draw_package('20000000-0000-4000-8000-000000000001', 1) $$,
                 '42501', null, 'a signed-in user cannot call private.draw_package');
select throws_ok($$ select private.schedule_conflict('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', null, '2027-06-01 15:00+00', '2027-06-01 16:00+00', 0, 0) $$,
                 '42501', null, 'a signed-in user cannot call private.schedule_conflict');
reset role;

select * from finish();
rollback;
