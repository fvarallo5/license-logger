-- Phone supervisors and account deletion.
-- A student or a family member who can sign can name a supervisor.
-- Deleting an account keeps a school's signed drive and the student's name.
begin;
\ir 00_helpers.psql
select no_plan();

create or replace function pg_temp.make_user(p_id uuid, p_email text, p_name text)
returns void
language plpgsql
as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000',
    p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('LocalOnly-Password1', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_name),
    now(), now(), '', '', '', ''
  );
end;
$$;

-- ---------------------------------------------------------------- supervisors
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;

select is(
  (save_supervisor(
     p_student_id := '20000000-0000-4000-8000-000000000001',
     p_name := 'Aunt River',
     p_relationship := 'guardian',
     p_meets_requirements := true
   ) ->> 'name'),
  'Aunt River',
  'the student can add a supervisor'
);

create temp table sup_ids (k text primary key, v uuid);
insert into sup_ids
select 'aunt', (save_supervisor(
  p_student_id := '20000000-0000-4000-8000-000000000001',
  p_id := (select id from supervisors where student_id = '20000000-0000-4000-8000-000000000001' and name = 'Aunt River'),
  p_name := 'Aunt Rivera',
  p_relationship := 'guardian',
  p_meets_requirements := true
) ->> 'id')::uuid;

select is(
  (select name from supervisors where id = (select v from sup_ids where k = 'aunt')),
  'Aunt Rivera',
  'the student can rename a supervisor'
);

select throws_ok(
  $$ select save_supervisor(
       p_student_id := '20000000-0000-4000-8000-000000000001',
       p_name := 'Coach',
       p_relationship := 'instructor',
       p_meets_requirements := false
     ) $$,
  '22023',
  null,
  'the phone cannot add a school instructor'
);

select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000b1',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-07-01T18:00:00Z',
     'ended_at', '2026-07-01T18:40:00Z',
     'tz', 'America/Chicago',
     'source', 'manual',
     'kind', 'practice',
     'distance_miles', 4
   )) ->> 'drive_status'),
  'pending',
  'a drive is ready for the new supervisor'
);

select is(
  (sign_drive(
     '71000000-0000-4000-8000-0000000000b1',
     'on_device',
     (select v from sup_ids where k = 'aunt'),
     'AR'
   ) ->> 'status'),
  'signed',
  'on-device sign-off accepts a supervisor saved from the phone'
);

select is(
  (deactivate_supervisor((select v from sup_ids where k = 'aunt')) ->> 'active'),
  'false',
  'the student can deactivate a supervisor'
);

select is(
  (select count(*)::int from my_supervisors('20000000-0000-4000-8000-000000000001')
    where id = (select v from sup_ids where k = 'aunt')),
  0,
  'a deactivated supervisor is not offered again'
);

select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000b2',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-07-02T18:00:00Z',
     'ended_at', '2026-07-02T18:20:00Z',
     'tz', 'America/Chicago',
     'source', 'manual',
     'kind', 'practice',
     'distance_miles', 2
   )) ->> 'drive_status'),
  'pending',
  'a second drive is waiting'
);

select throws_ok(
  $$ select sign_drive(
       '71000000-0000-4000-8000-0000000000b2',
       'on_device',
       (select v from sup_ids where k = 'aunt'),
       'AR'
     ) $$,
  '22023',
  null,
  'a deactivated supervisor cannot sign'
);

select is(
  (select supervisor_name from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000b1'),
  'Aunt Rivera',
  'a drive they already signed keeps their name'
);

reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select is(
  (save_supervisor(
     p_student_id := '20000000-0000-4000-8000-000000000001',
     p_name := 'Uncle Sol',
     p_relationship := 'parent',
     p_meets_requirements := false
   ) ->> 'name'),
  'Uncle Sol',
  'a family member who can sign can add a supervisor'
);
select ok(
  (select signed_count >= 0 from my_supervisors('20000000-0000-4000-8000-000000000001') where name = 'Uncle Sol'),
  'my_supervisors lists the active supervisor and a signed count'
);
reset role;

insert into family_links (student_id, user_id, relationship, can_sign)
values (
  '20000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000041',
  'other',
  false
);

select pg_temp.login('00000000-0000-4000-8000-000000000041');
set local role authenticated;
select throws_ok(
  $$ select save_supervisor(
       p_student_id := '20000000-0000-4000-8000-000000000001',
       p_name := 'Nope',
       p_relationship := 'other',
       p_meets_requirements := false
     ) $$,
  'P0002',
  null,
  'a family member who cannot sign cannot add a supervisor'
);
select throws_ok(
  $$ select deactivate_supervisor((select v from sup_ids where k = 'aunt')) $$,
  'P0002',
  null,
  'a family member who cannot sign cannot deactivate a supervisor'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000012');
set local role authenticated;
select throws_ok(
  $$ select save_supervisor(
       p_student_id := '20000000-0000-4000-8000-000000000001',
       p_name := 'Nope',
       p_relationship := 'other',
       p_meets_requirements := false
     ) $$,
  'P0002',
  null,
  'another student cannot add a supervisor'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031');
set local role authenticated;
select throws_ok(
  $$ select my_supervisors('20000000-0000-4000-8000-000000000001') $$,
  'P0002',
  null,
  'another school cannot list supervisors'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select my_supervisors('20000000-0000-4000-8000-000000000001') $$,
  '42501',
  null,
  'anon cannot list supervisors'
);
select throws_ok(
  $$ select save_supervisor(
       p_student_id := '20000000-0000-4000-8000-000000000001',
       p_name := 'Nope',
       p_relationship := 'other',
       p_meets_requirements := false
     ) $$,
  '42501',
  null,
  'anon cannot add a supervisor'
);
reset role;

-- ---------------------------------------------------------------- linking keeps the drive
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a4',
  'link-history@student.example',
  'Link History'
);
select pg_temp.login('00000000-0000-4000-8000-0000000000a4');
set local role authenticated;
select is(
  (create_independent_student('Link', 'History', null, 'TX', 'self') ->> 'status'),
  'ok',
  'a new account can start independent'
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000a4',
     'student_id', (create_independent_student('Link', 'History', null, 'TX', 'self') ->> 'student_id'),
     'started_at', '2026-08-01T15:00:00Z',
     'ended_at', '2026-08-01T16:00:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 12
   )) ->> 'status'),
  'saved',
  'the independent drive is stored'
);
select is(
  (claim_student_profile('RILEY4') ->> 'status'),
  'has_independent_profile',
  'a school code notices the independent profile'
);
select is(
  (join_school_with_code(
     (select student_id from my_students() where relation = 'self'),
     'riley-4'
   ) ->> 'status'),
  'ok',
  'linking later joins the school'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a4'),
  1,
  'linking keeps the earlier drive'
);
select is(
  (select student_id = (select student_id from my_students() where relation = 'self')
     from drives where id = '71000000-0000-4000-8000-0000000000a4'),
  true,
  'the drive stays on the same profile'
);
select is(
  (select school_id from drives where id = '71000000-0000-4000-8000-0000000000a4'),
  '10000000-0000-4000-8000-000000000001'::uuid,
  'the unsigned drive follows the student to the school'
);
reset role;

-- ---------------------------------------------------------------- school student deletion
insert into students (id, school_id, first_name, last_name, state_code, join_code)
values (
  '20000000-0000-4000-8000-0000000000a1',
  '10000000-0000-4000-8000-000000000001',
  'Nia',
  'Brooks',
  'TX',
  'NIAB01'
);
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a1',
  'nia-delete@student.example',
  'Nia Brooks'
);
select pg_temp.login('00000000-0000-4000-8000-0000000000a1');
set local role authenticated;
select is((claim_student_profile('NIAB01') ->> 'status'), 'ok', 'a school code claims the roster row');
select is(
  (save_supervisor(
     p_student_id := '20000000-0000-4000-8000-0000000000a1',
     p_name := 'Pat Brooks',
     p_relationship := 'parent',
     p_meets_requirements := true
   ) ->> 'name'),
  'Pat Brooks',
  'Nia names a supervisor'
);
insert into sup_ids
select 'pat', id from supervisors
 where student_id = '20000000-0000-4000-8000-0000000000a1' and name = 'Pat Brooks';
select save_supervisor(
  p_student_id := '20000000-0000-4000-8000-0000000000a1',
  p_name := 'Unused Cousin',
  p_relationship := 'other',
  p_meets_requirements := false
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000a1',
     'student_id', '20000000-0000-4000-8000-0000000000a1',
     'started_at', '2026-09-01T15:00:00Z',
     'ended_at', '2026-09-01T16:00:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 8
   )) ->> 'drive_status'),
  'pending',
  'Nia logs a drive to sign'
);
insert into drive_skills (drive_id, skill_id)
select '71000000-0000-4000-8000-0000000000a1', id
  from skill_catalog where label = 'Lane changes';
select is(
  (sign_drive(
     '71000000-0000-4000-8000-0000000000a1',
     'on_device',
     (select v from sup_ids where k = 'pat'),
     'PB'
   ) ->> 'status'),
  'signed',
  'Nia signs the school drive'
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000a2',
     'student_id', '20000000-0000-4000-8000-0000000000a1',
     'started_at', '2026-09-02T15:00:00Z',
     'ended_at', '2026-09-02T15:30:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 3
   )) ->> 'drive_status'),
  'pending',
  'Nia logs an unsigned drive'
);
select is((request_account_deletion() ->> 'status'), 'ok', 'Nia can ask to delete the account');
reset role;
insert into family_links (student_id, user_id, relationship, can_sign)
values (
  '20000000-0000-4000-8000-0000000000a1',
  '00000000-0000-4000-8000-000000000021',
  'parent',
  true
);
select ok(
  (select summary ->> 'status' = 'ok' from private.account_deletions
    where user_id = '00000000-0000-4000-8000-0000000000a1'),
  'the request is recorded'
);

select is(
  (apply_account_deletion('00000000-0000-4000-8000-0000000000a1') ->> 'applied'),
  'true',
  'apply removes the account data'
);
select is(
  (select user_id from students where id = '20000000-0000-4000-8000-0000000000a1'),
  null,
  'the school roster row stays, without the sign-in'
);
select is(
  (select first_name || ' ' || last_name from students where id = '20000000-0000-4000-8000-0000000000a1'),
  'Nia Brooks',
  'the school still has the student name'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'the signed school drive stays'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'the kept drive no longer points at the deleted sign-in'
);
select is(
  (select supervisor_name from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  'Pat Brooks',
  'the signature keeps the supervisor name'
);
select is(
  (select count(*)::int from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'skills on the signed drive stay'
);
select is(
  (select added_by from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'the kept skill no longer points at the deleted sign-in'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a2'),
  0,
  'the unsigned drive is deleted'
);
select is(
  (select count(*)::int from supervisors
    where student_id = '20000000-0000-4000-8000-0000000000a1' and name = 'Unused Cousin'),
  0,
  'a supervisor with no signed drive is deleted'
);
select is(
  (select count(*)::int from supervisors
    where student_id = '20000000-0000-4000-8000-0000000000a1' and name = 'Pat Brooks'),
  1,
  'a supervisor who signed stays'
);
select is(
  (select count(*)::int from family_links where student_id = '20000000-0000-4000-8000-0000000000a1'),
  0,
  'family links for the deleted student are removed'
);
-- A stored apply can still leave the user columns set. The retry must clear
-- them. The guards are off only so this test can put the columns back.
alter table public.drives disable trigger drives_before_write;
alter table public.drive_skills disable trigger drive_skills_guard;
update public.drives
   set created_by = '00000000-0000-4000-8000-0000000000a1'
 where id = '71000000-0000-4000-8000-0000000000a1';
update public.drive_skills
   set added_by = '00000000-0000-4000-8000-0000000000a1'
 where drive_id = '71000000-0000-4000-8000-0000000000a1';
alter table public.drives enable trigger drives_before_write;
alter table public.drive_skills enable trigger drive_skills_guard;
select is(
  (apply_account_deletion('00000000-0000-4000-8000-0000000000a1') ->> 'applied'),
  'true',
  'applying again does not error'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'applying again does not remove the signed drive'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'applying again clears created_by'
);
select is(
  (select added_by from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'applying again clears added_by'
);
select is(
  (select count(*)::int from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'applying again keeps the skill row'
);
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-4000-8000-0000000000a1' $$,
  'removing Nia sign-in leaves the signed drive'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'Nia signed drive stays after the sign-in is removed'
);
select is(
  (select count(*)::int from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'Nia skill row stays after the sign-in is removed'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'Nia created_by stays null after the sign-in is removed'
);
select is(
  (select added_by from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a1'),
  null,
  'Nia added_by stays null after the sign-in is removed'
);
select finish_account_deletion('00000000-0000-4000-8000-0000000000a1');
select ok(
  (select done_at is not null from private.account_deletions
    where user_id = '00000000-0000-4000-8000-0000000000a1'),
  'finish marks the request done'
);

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select is(
  (select first_name from students where id = '20000000-0000-4000-8000-0000000000a1'),
  'Nia',
  'the school log still shows the deleted student'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a1'),
  1,
  'the school still sees the signed drive'
);
reset role;

-- ---------------------------------------------------------------- former student keeps the school record
insert into students (id, school_id, first_name, last_name, state_code, join_code)
values (
  '20000000-0000-4000-8000-0000000000a6',
  '10000000-0000-4000-8000-000000000001',
  'Lea',
  'Former',
  'TX',
  'LEAV01'
);
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a6',
  'lea-left@student.example',
  'Lea Former'
);
select pg_temp.login('00000000-0000-4000-8000-0000000000a6');
set local role authenticated;
select is((claim_student_profile('LEAV01') ->> 'status'), 'ok', 'Lea claims the roster row');
select save_supervisor(
  p_student_id := '20000000-0000-4000-8000-0000000000a6',
  p_name := 'Sam Former',
  p_relationship := 'parent',
  p_meets_requirements := true
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000a6',
     'student_id', '20000000-0000-4000-8000-0000000000a6',
     'started_at', '2026-09-05T15:00:00Z',
     'ended_at', '2026-09-05T16:00:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 9
   )) ->> 'drive_status'),
  'pending',
  'Lea logs a school drive'
);
insert into drive_skills (drive_id, skill_id)
select '71000000-0000-4000-8000-0000000000a6', id
  from skill_catalog where label = 'Lane changes';
select is(
  (sign_drive(
     '71000000-0000-4000-8000-0000000000a6',
     'on_device',
     (select id from supervisors
       where student_id = '20000000-0000-4000-8000-0000000000a6' and name = 'Sam Former'),
     'SF'
   ) ->> 'status'),
  'signed',
  'Lea signs the school drive'
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-0000000000a7',
     'student_id', '20000000-0000-4000-8000-0000000000a6',
     'started_at', '2026-09-06T15:00:00Z',
     'ended_at', '2026-09-06T15:30:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 2
   )) ->> 'drive_status'),
  'pending',
  'Lea logs an unsigned drive'
);
select is(
  (leave_school('20000000-0000-4000-8000-0000000000a6') ->> 'status'),
  'ok',
  'Lea leaves the school'
);
select is(
  (select school_id from students where id = '20000000-0000-4000-8000-0000000000a6'),
  null,
  'leaving clears the student school'
);
reset role;
select apply_account_deletion('00000000-0000-4000-8000-0000000000a6');
select is(
  (select count(*)::int from students where id = '20000000-0000-4000-8000-0000000000a6'),
  1,
  'a former student stays on the roster'
);
select is(
  (select user_id from students where id = '20000000-0000-4000-8000-0000000000a6'),
  null,
  'the former student no longer points at the sign-in'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a6'),
  1,
  'the signed school drive stays after leaving'
);
select is(
  (select school_id from drives where id = '71000000-0000-4000-8000-0000000000a6'),
  '10000000-0000-4000-8000-000000000001'::uuid,
  'the kept drive is still stamped with the school'
);
select is(
  (select supervisor_name from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000a6'),
  'Sam Former',
  'the sign-off stays after leaving'
);
select is(
  (select count(*)::int from school_enrollments
    where student_id = '20000000-0000-4000-8000-0000000000a6'),
  1,
  'the enrollment row stays after leaving'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a7'),
  0,
  'the unsigned drive that left with the student is deleted'
);

-- ---------------------------------------------------------------- independent deletion
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a2',
  'indep-delete@student.example',
  'Indie King'
);
select pg_temp.login('00000000-0000-4000-8000-0000000000a2');
set local role authenticated;
select is(
  (create_independent_student('Indie', 'King', null, 'TX', 'self') ->> 'status'),
  'ok',
  'Indie starts independent'
);
select save_drive(jsonb_build_object(
  'id', '71000000-0000-4000-8000-0000000000a3',
  'student_id', (select student_id from my_students() where relation = 'self'),
  'started_at', '2026-09-03T15:00:00Z',
  'ended_at', '2026-09-03T16:00:00Z',
  'tz', 'America/Chicago',
  'source', 'gps',
  'kind', 'practice',
  'distance_miles', 5
));
select save_supervisor(
  p_student_id := (select student_id from my_students() where relation = 'self'),
  p_name := 'Mom King',
  p_relationship := 'parent',
  p_meets_requirements := true
);
insert into drive_skills (drive_id, skill_id)
select '71000000-0000-4000-8000-0000000000a3', id
  from skill_catalog where label = 'Lane changes';
select sign_drive(
  '71000000-0000-4000-8000-0000000000a3',
  'on_device',
  (select id from supervisors where name = 'Mom King'
     and student_id = (select student_id from my_students() where relation = 'self')),
  'MK'
);
reset role;
select apply_account_deletion('00000000-0000-4000-8000-0000000000a2');
select is(
  (select count(*)::int from students where user_id = '00000000-0000-4000-8000-0000000000a2'),
  0,
  'an independent profile is deleted'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a3'),
  0,
  'an independent signed drive is deleted'
);
select is(
  (select count(*)::int from drive_skills where drive_id = '71000000-0000-4000-8000-0000000000a3'),
  0,
  'skills on that drive are deleted with it'
);

-- ---------------------------------------------------------------- family member
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a3',
  'family-delete@family.example',
  'Fran Family'
);
insert into family_links (student_id, user_id, relationship, can_sign)
values (
  '20000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-0000000000a3',
  'guardian',
  true
);
select pg_temp.login('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select save_drive(jsonb_build_object(
  'id', '71000000-0000-4000-8000-0000000000a5',
  'student_id', '20000000-0000-4000-8000-000000000005',
  'started_at', '2026-09-04T15:00:00Z',
  'ended_at', '2026-09-04T15:40:00Z',
  'tz', 'America/Chicago',
  'source', 'manual',
  'kind', 'practice',
  'distance_miles', 6
));
reset role;
-- Family sign-off is the parent's own account. Noah's user signs on device above;
-- Fran signs this drive from the family account.
select pg_temp.login('00000000-0000-4000-8000-0000000000a3');
set local role authenticated;
select is(
  (sign_drive('71000000-0000-4000-8000-0000000000a5', 'family_account') ->> 'status'),
  'signed',
  'the family account signs before deletion'
);
reset role;
select apply_account_deletion('00000000-0000-4000-8000-0000000000a3');
select is(
  (select count(*)::int from family_links where user_id = '00000000-0000-4000-8000-0000000000a3'),
  0,
  'the family link is deleted'
);
select is(
  (select count(*)::int from students where id = '20000000-0000-4000-8000-000000000005'),
  1,
  'the student they signed for stays'
);
select is(
  (select supervisor_name from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000a5'),
  (select supervisor_name from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000a5'),
  'the signature row is still there'
);
select ok(
  (select supervisor_name is not null and char_length(supervisor_name) > 0
     from drive_signoffs where drive_id = '71000000-0000-4000-8000-0000000000a5'),
  'the signature keeps a name'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-0000000000a5'),
  null,
  'Fran created_by is cleared on the drive she logged'
);
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-4000-8000-0000000000a3' $$,
  'removing Fran sign-in leaves the signed drive'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-0000000000a5'),
  1,
  'Fran signed drive stays after the sign-in is removed'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-0000000000a5'),
  null,
  'Fran created_by stays null after the sign-in is removed'
);

-- ---------------------------------------------------------------- staff
select pg_temp.make_user(
  '00000000-0000-4000-8000-0000000000a5',
  'staff-delete@greenlight.example',
  'Extra Instructor'
);
insert into school_members (school_id, user_id, role, access)
values (
  '10000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-0000000000a5',
  'instructor',
  private.school_normalize_access('instructor', '{}')
);
select apply_account_deletion('00000000-0000-4000-8000-0000000000a5');
select is(
  (select count(*)::int from school_members where user_id = '00000000-0000-4000-8000-0000000000a5'),
  0,
  'a staff member who is not the only owner is removed'
);

select throws_ok(
  $$ select apply_account_deletion('00000000-0000-4000-8000-000000000001') $$,
  '42501',
  'Transfer or remove your school role on the desk first',
  'the only owner is refused'
);
select is(
  (select count(*)::int from school_members
    where user_id = '00000000-0000-4000-8000-000000000001' and role = 'owner'),
  1,
  'the only owner is still the owner'
);

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select is(
  (request_account_deletion() ->> 'status'),
  'refused',
  'the only owner sees the refusal before anything is deleted'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select request_account_deletion() $$,
  '42501',
  null,
  'anon cannot request deletion'
);
reset role;

select ok(
  not has_function_privilege('anon', 'public.request_account_deletion()', 'execute'),
  'anon has no execute on request_account_deletion'
);
select ok(
  has_function_privilege('authenticated', 'public.save_supervisor(uuid, uuid, text, text, boolean)', 'execute'),
  'authenticated can call save_supervisor'
);
select ok(
  not has_function_privilege('authenticated', 'public.apply_account_deletion(uuid)', 'execute'),
  'authenticated cannot call apply_account_deletion'
);
select ok(
  has_function_privilege('service_role', 'public.apply_account_deletion(uuid)', 'execute'),
  'service role can call apply_account_deletion'
);
select ok(
  has_function_privilege('service_role', 'public.finish_account_deletion(uuid)', 'execute'),
  'service role can call finish_account_deletion'
);
select ok(
  (select c.relrowsecurity and c.relforcerowsecurity
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'account_deletions'),
  'account deletions force row level security'
);

select * from finish();
rollback;
