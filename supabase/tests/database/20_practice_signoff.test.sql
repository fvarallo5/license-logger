-- M04: one signature locks a practice drive. The other method is refused.
-- Instructor sign-off is refused on practice and still allowed on a lesson.
-- Skills saved with set_drive_skills show on the desk list and the family list.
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

-- Instructor cannot sign a practice drive. The lesson path is unchanged.
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select sign_drive(pg_temp.drive('D-1018'), 'instructor') $$,
  '42501',
  'Only the school can sign lessons',
  'instructor method is refused on a practice drive'
);
reset role;

-- The student tags a skill, then the phone signs with initials.
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select lives_ok(
  $$ select set_drive_skills(pg_temp.drive('D-1018'), array[pg_temp.skill('Lane changes')]) $$,
  'student saves the skills trained on a practice drive'
);
select is(
  (select status from drives where id = pg_temp.drive('D-1018')),
  'pending',
  'saving skills leaves the drive unsigned'
);
select is(
  (sign_drive(
     pg_temp.drive('D-1017'),
     'on_device',
     '40000000-0000-4000-8000-000000000001',
     'AL'
   ) ->> 'status'),
  'signed',
  'on-device initials sign a practice drive'
);
select ok(
  (select locked_at is not null from drives where id = pg_temp.drive('D-1017')),
  'the first on-device signature locks the drive'
);
reset role;

-- The family path cannot sign that same drive.
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(
  $$ select sign_drive(pg_temp.drive('D-1017'), 'family_account') $$,
  '22023',
  'Only finished, unsigned drives can be signed (status is signed)',
  'family account cannot sign a drive already signed on the phone'
);
select is(
  (select method from drive_signoffs where drive_id = pg_temp.drive('D-1017')),
  'on_device',
  'the first method stays on the sign-off'
);
reset role;

-- Family signs the other pending drive. The phone path is then refused.
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select ok(
  exists (
    select 1
      from family_pending_drives('20000000-0000-4000-8000-000000000001') f
     where f.drive_id = pg_temp.drive('D-1018')
       and 'Lane changes' = any (f.skill_labels)
  ),
  'family page shows the skill saved on the phone'
);
select is(
  (sign_drive(pg_temp.drive('D-1018'), 'family_account') ->> 'status'),
  'signed',
  'family account signs a practice drive'
);
select ok(
  (select locked_at is not null from drives where id = pg_temp.drive('D-1018')),
  'the first family signature locks the drive'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select throws_ok(
  $$ select sign_drive(
       pg_temp.drive('D-1018'),
       'on_device',
       '40000000-0000-4000-8000-000000000001',
       'AL'
     ) $$,
  '22023',
  'Only finished, unsigned drives can be signed (status is signed)',
  'on-device initials cannot sign a drive the family already signed'
);
select throws_ok(
  $$ select set_drive_skills(pg_temp.drive('D-1018'), array[pg_temp.skill('Backing up')]) $$,
  '42501',
  'This drive is signed and locked',
  'skills cannot be edited after the drive is signed'
);
select is(
  (select signoff_method from my_drives_since('20000000-0000-4000-8000-000000000001')
    where id = pg_temp.drive('D-1017')),
  'on_device',
  'pull includes the on-device method'
);
select is(
  (select signoff_method from my_drives_since('20000000-0000-4000-8000-000000000001')
    where id = pg_temp.drive('D-1018')),
  'family_account',
  'pull includes the family method'
);
select is(
  (select signer_name from my_drives_since('20000000-0000-4000-8000-000000000001')
    where id = pg_temp.drive('D-1018')),
  'Ana Lopez',
  'pull includes who signed'
);
reset role;

-- Desk list still shows the skill after the family signature.
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select ok(
  exists (
    select 1
      from list_drives('20000000-0000-4000-8000-000000000001') d
     where d.id = pg_temp.drive('D-1018')
       and 'Lane changes' = any (d.skill_labels)
  ),
  'desk drive list shows the skill saved on the phone'
);
reset role;

-- Instructor sign-off still works on a school lesson, once.
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
insert into drives (id, student_id, kind, source, status, started_at, ended_at, duration_minutes, tz)
values (
  '71000000-0000-4000-8000-0000000000d4',
  '20000000-0000-4000-8000-000000000001',
  'lesson',
  'instructor',
  'pending',
  timestamptz '2026-10-21 15:00+00',
  timestamptz '2026-10-21 16:00+00',
  60,
  'America/Chicago'
);
select is(
  (sign_drive('71000000-0000-4000-8000-0000000000d4', 'instructor') ->> 'status'),
  'signed',
  'instructor method still signs a school lesson'
);
select throws_ok(
  $$ select sign_drive('71000000-0000-4000-8000-0000000000d4', 'instructor') $$,
  '22023',
  null,
  'a school lesson cannot be signed twice'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, kind, source, status, started_at, ended_at, duration_minutes, tz)
values (
  '71000000-0000-4000-8000-0000000000d5',
  '20000000-0000-4000-8000-000000000001',
  'practice',
  'manual',
  'pending',
  timestamptz '2026-10-22 15:00+00',
  timestamptz '2026-10-22 16:00+00',
  60,
  'America/Chicago'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select sign_drive('71000000-0000-4000-8000-0000000000d5', 'instructor') $$,
  '42501',
  'Only the school can sign lessons',
  'instructor method stays refused on an unsigned practice drive'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select sign_drive(pg_temp.drive('D-1019'), 'family_account') $$,
  '42501',
  null,
  'anon cannot sign a practice drive'
);
reset role;

select * from finish();
rollback;
