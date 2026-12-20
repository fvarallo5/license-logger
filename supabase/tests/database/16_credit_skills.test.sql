-- Clock credit, recorded miles, and skills on a drive (B10).
begin;
\ir 00_helpers.psql
select no_plan();

create or replace function pg_temp.skill(p_label text) returns uuid
language sql immutable as $$
  select extensions.uuid_generate_v5(
    '6ba7b811-9dad-11d1-80b4-00c04fd430c8'::uuid,
    'licenselogger-skill:' || p_label
  );
$$;

-- ---------------------------------------------------------------------------
-- Credit is the clock. The phone's minutes are overwritten.
-- June 1 2026 is CDT (UTC-5): 20:00Z is 15:00 in Chicago.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;

insert into drives (id, student_id, started_at, ended_at, duration_minutes, night_minutes, distance_miles, status, tz)
values ('71000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 20:00+00', timestamptz '2026-06-01 20:30+00',
        4, 0, 1, 'pending', 'America/Chicago');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000010'), 30,
          'a 30-minute drive covering 1 mile credits 30 minutes');
select is((select night_minutes from drives where id = '71000000-0000-4000-8000-000000000010'), 0,
          'afternoon drive has no night minutes');
select is((select distance_miles from drives where id = '71000000-0000-4000-8000-000000000010'), 1.0::numeric,
          '1 mile is stored');

insert into drives (id, student_id, started_at, ended_at, duration_minutes, night_minutes, distance_miles, status, tz)
values ('71000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 20:40+00', timestamptz '2026-06-01 20:50+00',
        1, 0, 0.2, 'pending', 'America/Chicago');
select is((select count(*)::int from drives where id = '71000000-0000-4000-8000-000000000011'), 1,
          'a 0.2-mile drive is saved');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000011'), 10,
          'a 0.2-mile drive is credited for its clock');
select is((select distance_miles from drives where id = '71000000-0000-4000-8000-000000000011'), 0.2::numeric,
          '0.2 miles stay on the drive');

-- 22:30Z–23:30Z is 17:30–18:30 Chicago. Night window starts at 18:00, so 30 of 60.
insert into drives (id, student_id, started_at, ended_at, duration_minutes, night_minutes, distance_miles, status, tz)
values ('71000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 22:30+00', timestamptz '2026-06-01 23:30+00',
        4, 2, 1, 'pending', 'America/Chicago');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000012'), 60,
          'a drive that crosses 6 pm credits the full hour');
select is((select night_minutes from drives where id = '71000000-0000-4000-8000-000000000012'), 30,
          'night minutes are the part after 6 pm, not scaled by miles');

select lives_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000011', array[pg_temp.skill('Parallel parking')]) $$,
  'student sets a skill on their own unsigned drive');
select is(
  (select skill_labels from list_drives('20000000-0000-4000-8000-000000000001')
    where id = '71000000-0000-4000-8000-000000000011'),
  array['Parallel parking']::text[],
  'list_drives returns the skill label');
select is(
  (select distance_miles from list_drives('20000000-0000-4000-8000-000000000001')
    where id = '71000000-0000-4000-8000-000000000011'),
  0.2::numeric,
  'list_drives returns miles to 1 decimal');
select is(
  (select times_practiced from student_skill_progress('20000000-0000-4000-8000-000000000001')
    where skill_id = pg_temp.skill('Parallel parking')),
  1, 'progress counts the unsigned pending drive');
select is(
  (select last_practiced from student_skill_progress('20000000-0000-4000-8000-000000000001')
    where skill_id = pg_temp.skill('Parallel parking')),
  date '2026-06-01', 'progress records the local date');

select is((sign_drive('71000000-0000-4000-8000-000000000010', 'on_device',
                      '40000000-0000-4000-8000-000000000001', 'AL') ->> 'status'),
          'signed', 'student signs the 30-minute drive');
select throws_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000010', array[pg_temp.skill('Backing up')]) $$,
  '42501', 'This drive is signed and locked',
  'student cannot set skills after signing');
select throws_ok(
  $$ select set_drive_skills(pg_temp.drive('D-1019'), array[pg_temp.skill('Backing up')]) $$,
  'P0002', 'Drive not found',
  'student cannot set skills on another student''s drive');
reset role;

-- Family signer, while the practice drive is still pending.
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is(
  (select distance_miles from pending_signoffs() where drive_id = '71000000-0000-4000-8000-000000000011'),
  0.2::numeric, 'pending_signoffs shows miles');
select is(
  (select skill_labels from pending_signoffs() where drive_id = '71000000-0000-4000-8000-000000000011'),
  array['Parallel parking']::text[],
  'pending_signoffs shows skills');
select lives_ok(
  $$ select set_drive_skills(pg_temp.drive('D-1018'),
       array[pg_temp.skill('Parallel parking'), pg_temp.skill('Backing up')]) $$,
  'family signer sets skills on a pending practice drive');
select is(
  (select skill_labels from pending_signoffs() where drive_id = pg_temp.drive('D-1018')),
  array['Parallel parking', 'Backing up']::text[],
  'family skill set is stored in catalog order');
select is((sign_drive(pg_temp.drive('D-1018'), 'family_account') ->> 'status'), 'signed',
          'family signs the practice drive');
select throws_ok(
  $$ select set_drive_skills(pg_temp.drive('D-1018'), array[pg_temp.skill('Lane changes')]) $$,
  '42501', 'This drive is signed and locked',
  'family cannot change skills after signing');
reset role;

-- Instructor: own lesson yes, someone else's practice no.
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
insert into drives (id, student_id, kind, source, status, started_at, ended_at, duration_minutes, tz)
values ('71000000-0000-4000-8000-000000000020', '20000000-0000-4000-8000-000000000001',
        'lesson', 'instructor', 'pending',
        timestamptz '2026-06-02 21:00+00', timestamptz '2026-06-02 22:00+00', 4, 'America/Chicago');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000020'), 60,
          'lesson credit is the clock too');
select lives_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000020', array[pg_temp.skill('Lane changes')]) $$,
  'instructor sets skills on their lesson');
select throws_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000011', array[pg_temp.skill('Lane changes')]) $$,
  '42501', 'Not allowed',
  'instructor cannot set skills on a practice drive');
select throws_ok(
  $$ insert into skill_catalog (school_id, label, sort) values
       ('10000000-0000-4000-8000-000000000001', 'Hill starts', 200) $$,
  '42501', null, 'instructor cannot add a catalog skill');
select throws_ok(
  $$ insert into skill_hides (school_id, skill_id)
     values ('10000000-0000-4000-8000-000000000001', pg_temp.skill('Roundabouts')) $$,
  '42501', null, 'instructor cannot hide a built-in');
reset role;

-- Owner adds a school skill and hides a built-in.
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select lives_ok(
  $$ insert into skill_catalog (id, school_id, label, sort)
     values ('71000000-0000-4000-8000-000000000030', '10000000-0000-4000-8000-000000000001', 'Hill starts', 200) $$,
  'owner adds a school skill');
select lives_ok(
  $$ insert into skill_hides (school_id, skill_id)
     values ('10000000-0000-4000-8000-000000000001', pg_temp.skill('Roundabouts')) $$,
  'owner hides a built-in');
delete from skill_catalog where id = pg_temp.skill('Parallel parking');
select is((select count(*)::int from skill_catalog where id = pg_temp.skill('Parallel parking')), 1,
          'owner cannot delete a built-in');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select is(
  (select count(*)::int from student_skill_progress('20000000-0000-4000-8000-000000000001')
    where label = 'Hill starts'),
  1, 'school skill shows on progress with zero practices');
select is(
  (select times_practiced from student_skill_progress('20000000-0000-4000-8000-000000000001')
    where label = 'Hill starts'),
  0, 'unpracticed school skill is listed');
select is(
  (select count(*)::int from student_skill_progress('20000000-0000-4000-8000-000000000001')
    where label = 'Roundabouts'),
  0, 'a hidden built-in drops off progress');
select throws_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000011', array[pg_temp.skill('Roundabouts')]) $$,
  '22023', 'Unknown skill',
  'a hidden built-in cannot be added');
select throws_ok(
  $$ insert into skill_catalog (school_id, label) values ('10000000-0000-4000-8000-000000000001', 'Student skill') $$,
  '42501', null, 'student cannot add a catalog skill');
reset role;

-- Another school sees built-ins only, and cannot touch Green Light drives.
select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select is((select count(*)::int from skill_catalog where school_id is null), 14, 'other school sees the built-in list');
select is((select count(*)::int from skill_catalog where label = 'Hill starts'), 0, 'other school cannot see a custom skill');
select is((select count(*)::int from skill_hides), 0, 'other school cannot see hides');
select is((select count(*)::int from drive_skills), 0, 'other school cannot see drive skills');
select throws_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000011', array[pg_temp.skill('Backing up')]) $$,
  'P0002', 'Drive not found',
  'other school cannot set skills');
select throws_ok(
  $$ select student_skill_progress('20000000-0000-4000-8000-000000000001') $$,
  'P0002', 'Student not found',
  'other school cannot read progress');
select throws_ok(
  $$ insert into skill_hides (school_id, skill_id)
     values ('10000000-0000-4000-8000-000000000001', pg_temp.skill('Night driving')) $$,
  '42501', null, 'other school cannot hide a skill for Green Light');
reset role;

-- Anon gets nothing.
select pg_temp.logout();
set local role anon;
select throws_ok($$ select * from skill_catalog $$, '42501', null, 'anon cannot read the catalog');
select throws_ok($$ select * from skill_hides $$, '42501', null, 'anon cannot read hides');
select throws_ok($$ select * from drive_skills $$, '42501', null, 'anon cannot read drive skills');
select throws_ok(
  $$ select set_drive_skills('71000000-0000-4000-8000-000000000011', array[pg_temp.skill('Backing up')]) $$,
  '42501', null, 'anon cannot set skills');
select throws_ok(
  $$ select student_skill_progress('20000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot read progress');
reset role;

-- Trusted writers keep the minutes they set. Recompute is owner-only and skips signed rows.
insert into drives (id, student_id, started_at, ended_at, duration_minutes, night_minutes, status, tz)
values ('71000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 20:00+00', timestamptz '2026-06-01 20:30+00',
        4, 0, 'pending', 'America/Chicago');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000013'), 4,
          'a trusted insert keeps the minutes it wrote');
select is((select old_minutes from private.drive_credit_preview()
            where drive_id = '71000000-0000-4000-8000-000000000013'), 4,
          'preview shows the stored minutes');
select is((select new_minutes from private.drive_credit_preview()
            where drive_id = '71000000-0000-4000-8000-000000000013'), 30,
          'preview shows the clock minutes');
select lives_ok(
  $$ select private.recompute_drive_credit('71000000-0000-4000-8000-000000000013') $$,
  'recompute updates an unsigned drive');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000013'), 30,
          'unsigned drive now matches the clock');

insert into drives (id, student_id, started_at, ended_at, duration_minutes, night_minutes, status, locked_at, tz)
values ('71000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 20:00+00', timestamptz '2026-06-01 20:30+00',
        4, 0, 'signed', now(), 'America/Chicago');
select throws_ok(
  $$ select private.recompute_drive_credit('71000000-0000-4000-8000-000000000014') $$,
  '42501', 'Signed drives are not recomputed',
  'a signed drive is not recomputed');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000014'), 4,
          'signed minutes stay as they were');

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select private.recompute_drive_credit('71000000-0000-4000-8000-000000000013') $$,
  '42501', null, 'authenticated cannot recompute');
select throws_ok(
  $$ select * from private.drive_credit_preview() $$,
  '42501', null, 'authenticated cannot preview credit');
reset role;

-- Equal night bounds mean the school counts no night minutes.
update schools set night_start = time '00:00', night_end = time '00:00'
 where id = '10000000-0000-4000-8000-000000000001';
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, started_at, ended_at, duration_minutes, status, tz)
values ('71000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-06-01 22:30+00', timestamptz '2026-06-01 23:30+00',
        1, 'pending', 'America/Chicago');
select is((select night_minutes from drives where id = '71000000-0000-4000-8000-000000000015'), 0,
          'a school with night turned off stores zero night minutes');
select is((select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000015'), 60,
          'turning night off does not change the clock credit');
reset role;

select is((select count(*)::int from skill_catalog where school_id is null and active), 14,
          'fourteen built-in skills are seeded');

select * from finish();
