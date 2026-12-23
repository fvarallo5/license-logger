-- Phone sync: save_drive is idempotent, the server owns the minutes, pull sees sign-offs.
begin;
\ir 00_helpers.psql
select no_plan();

-- Maya's phone. 30 minutes in the afternoon, 0.2 miles. The phone's own minutes are wrong on purpose.
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;

select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000010',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-06-15T20:00:00Z',
     'ended_at', '2026-06-15T20:30:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 0.2,
     'duration_minutes', 1,
     'night_minutes', 99
   )) ->> 'drive_status'),
  'pending',
  'save_drive stores a finished practice drive as pending'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-000000000010'),
  1,
  'one row for the phone id'
);
select is(
  (select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000010'),
  30,
  'a 30-minute drive credits 30 minutes; the phone''s 1 is ignored'
);
select is(
  (select night_minutes from drives where id = '71000000-0000-4000-8000-000000000010'),
  0,
  'afternoon drive has no night minutes; the phone''s 99 is ignored'
);
select is(
  (select distance_miles = 0.2 from drives where id = '71000000-0000-4000-8000-000000000010'),
  true,
  '0.2 miles are stored and do not change the credit'
);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-000000000010'),
  '00000000-0000-4000-8000-000000000011'::uuid,
  'save_drive records the signed-in phone user'
);

-- Same payload again: still one row, and the row is not rewritten.
create temp table drive_spot (spot tid);
insert into drive_spot select ctid from drives where id = '71000000-0000-4000-8000-000000000010';
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000010',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-06-15T20:00:00Z',
     'ended_at', '2026-06-15T20:30:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 0.2,
     'duration_minutes', 999,
     'night_minutes', 999
   )) ->> 'status'),
  'saved',
  'a repeated upload returns the saved row'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-000000000010'),
  1,
  'a repeated upload does not create a second drive'
);
select is(
  (select ctid = (select spot from drive_spot) from drives where id = '71000000-0000-4000-8000-000000000010'),
  true,
  'a repeated upload does not write the row again'
);

-- A changed payload updates the same unlocked row.
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000010',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-06-15T20:00:00Z',
     'ended_at', '2026-06-15T20:30:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 0.2,
     'notes', 'Added the lot'
   )) ->> 'status'),
  'saved',
  'an edit of an unsigned drive is accepted'
);
select is(
  (select notes from drives where id = '71000000-0000-4000-8000-000000000010'),
  'Added the lot',
  'the unsigned drive keeps the edited note'
);
select is(
  (select count(*)::int from drives where id = '71000000-0000-4000-8000-000000000010'),
  1,
  'an edit still leaves one row'
);

-- 11:30 PM to 11:50 PM in Los Angeles is that local day, not the next UTC day.
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000011',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-10-23T06:30:00Z',
     'ended_at', '2026-10-23T06:50:00Z',
     'tz', 'America/Los_Angeles',
     'source', 'gps',
     'kind', 'practice',
     'distance_miles', 4
   )) ->> 'local_date'),
  '2026-10-22',
  '11:30 PM Pacific stays on that local date'
);
select is(
  (select local_date from drives where id = '71000000-0000-4000-8000-000000000011'),
  date '2026-10-22',
  'stored local_date matches the phone time zone'
);
select is(
  (select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000011'),
  20,
  'the Pacific drive credits its 20 clock minutes'
);

select throws_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000019',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-15T20:00:00Z',
       'ended_at', '2026-06-15T20:30:00Z',
       'tz', 'Not/AZone',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  '22023',
  'Unknown time zone',
  'a bad time zone is refused'
);

select throws_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000019',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-15T20:00:00Z',
       'ended_at', '2026-06-15T20:30:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'lesson'
     )) $$,
  '22023',
  'The phone can only save practice drives',
  'the phone cannot save a lesson'
);

-- Hand-entered drives are flagged for the desk and the family list.
select lives_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000012',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-16T15:00:00Z',
       'ended_at', '2026-06-16T16:00:00Z',
       'tz', 'America/Chicago',
       'source', 'manual',
       'kind', 'practice',
       'start_label', 'Home',
       'notes', 'Logged from memory'
     )) $$,
  'a hand-entered drive saves'
);
select is(
  (select source from drives where id = '71000000-0000-4000-8000-000000000012'),
  'manual',
  'source manual is stored'
);
select is(
  (select manual from list_drives('20000000-0000-4000-8000-000000000001')
    where id = '71000000-0000-4000-8000-000000000012'),
  true,
  'list_drives flags a hand-entered drive'
);

-- Route points still land on drive_route_chunks, and a repeat chunk is a no-op.
insert into drive_route_chunks (drive_id, chunk_no, polyline, point_count, first_at, last_at, student_id)
values ('71000000-0000-4000-8000-000000000010', 0, '_p~iF~ps|U_ulLnnqC', 2,
        '2026-06-15T20:00:00Z', '2026-06-15T20:10:00Z', '20000000-0000-4000-8000-000000000099');
insert into drive_route_chunks (drive_id, chunk_no, polyline, point_count, first_at, last_at, student_id)
values ('71000000-0000-4000-8000-000000000010', 0, '_p~iF~ps|U_ulLnnqC', 2,
        '2026-06-15T20:00:00Z', '2026-06-15T20:10:00Z', '20000000-0000-4000-8000-000000000099')
on conflict do nothing;
insert into drive_route_chunks (drive_id, chunk_no, polyline, point_count, first_at, last_at, student_id)
values ('71000000-0000-4000-8000-000000000010', 1, '_mqNvxq`@', 1,
        '2026-06-15T20:10:00Z', '2026-06-15T20:30:00Z', '20000000-0000-4000-8000-000000000099');
select is(
  (select count(*)::int from drive_route_chunks where drive_id = '71000000-0000-4000-8000-000000000010'),
  2,
  'route points upload in pieces, and the repeated chunk does not duplicate'
);
select is(
  (select student_id from drive_route_chunks
    where drive_id = '71000000-0000-4000-8000-000000000010' and chunk_no = 0),
  '20000000-0000-4000-8000-000000000001'::uuid,
  'chunk student id comes from the drive'
);

-- Direct table insert still fills the server-owned fields the same way.
insert into drives (id, student_id, started_at, ended_at, tz, status, duration_minutes, night_minutes, distance_miles)
values ('71000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000001',
        timestamptz '2026-10-23 06:30:00+00', timestamptz '2026-10-23 06:50:00+00',
        'America/Los_Angeles', 'pending', 1, 1, 3);
select is(
  (select created_by from drives where id = '71000000-0000-4000-8000-000000000014'),
  '00000000-0000-4000-8000-000000000011'::uuid,
  'a direct phone insert records created_by'
);
select is(
  (select tz from drives where id = '71000000-0000-4000-8000-000000000014'),
  'America/Los_Angeles',
  'a direct phone insert keeps the drive time zone'
);
select is(
  (select local_date from drives where id = '71000000-0000-4000-8000-000000000014'),
  date '2026-10-22',
  'a direct phone insert gets the local date from that time zone'
);
select is(
  (select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000014'),
  20,
  'a direct phone insert does not keep the phone''s minute count'
);

-- Signing locks the row. A later upload does not change it.
select is(
  (sign_drive('71000000-0000-4000-8000-000000000010', 'on_device',
              '40000000-0000-4000-8000-000000000001', 'AL') ->> 'status'),
  'signed',
  'the drive can be signed'
);
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000010',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-06-15T20:00:00Z',
     'ended_at', '2026-06-15T21:00:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'notes', 'Should not stick',
     'distance_miles', 9
   )) ->> 'status'),
  'locked',
  'a signed drive returns locked so the phone stops retrying'
);
select is(
  (select notes from drives where id = '71000000-0000-4000-8000-000000000010'),
  'Added the lot',
  'the locked drive is unchanged'
);
select is(
  (select duration_minutes from drives where id = '71000000-0000-4000-8000-000000000010'),
  30,
  'the locked drive keeps its credited minutes'
);
select throws_ok(
  $$ insert into drive_route_chunks (drive_id, chunk_no, polyline, point_count, first_at, last_at, student_id)
     values ('71000000-0000-4000-8000-000000000010', 2, 'abc', 1, now(), now(),
             '20000000-0000-4000-8000-000000000001') $$,
  '42501',
  'This drive is signed and locked',
  'route chunks stop once the drive is signed'
);

-- Pull sees a drive after it is signed on the web (updated_at moves).
create temp table signed_mark (at timestamptz);
insert into signed_mark
select updated_at from drives where id = pg_temp.drive('D-1017');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select lives_ok(
  $$ select sign_drive(pg_temp.drive('D-1017'), 'family_account') $$,
  'a parent signs from the web'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;
select is(
  (select status from my_drives_since(
     '20000000-0000-4000-8000-000000000001',
     (select at from signed_mark),
     50
   ) where id = pg_temp.drive('D-1017')),
  'signed',
  'pull returns the drive after the web sign-off'
);
select ok(
  (select updated_at > (select at from signed_mark) from drives where id = pg_temp.drive('D-1017')),
  'signing moves updated_at so the next pull can see it'
);
select ok(
  (select signer_name is not null from my_drives_since(
     '20000000-0000-4000-8000-000000000001',
     (select at from signed_mark),
     50
   ) where id = pg_temp.drive('D-1017')),
  'pull includes the signer name'
);

-- Rejection reason comes down on the next pull.
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select is(
  (select manual from pending_signoffs() where drive_id = '71000000-0000-4000-8000-000000000012'),
  true,
  'the family pending list flags a hand-entered drive'
);
select lives_ok(
  $$ select reject_drive('71000000-0000-4000-8000-000000000012', 'Wrong day') $$,
  'a parent can reject the hand-entered drive'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;
select is(
  (select status from my_drives_since('20000000-0000-4000-8000-000000000001', null, 200)
    where id = '71000000-0000-4000-8000-000000000012'),
  'rejected',
  'pull shows the rejection'
);
select is(
  (select reason from my_drives_since('20000000-0000-4000-8000-000000000001', null, 200)
    where id = '71000000-0000-4000-8000-000000000012'),
  'Wrong day',
  'pull includes the reject reason'
);

-- A lost response retries the original payload. Rejection must stay put.
select lives_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000020',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-17T15:00:00Z',
       'ended_at', '2026-06-17T16:00:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice',
       'notes', 'Parked at school'
     )) $$,
  'a drive for the rejection retry saves'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select lives_ok(
  $$ select reject_drive('71000000-0000-4000-8000-000000000020', 'Wrong day') $$,
  'a parent rejects the drive before the phone retries'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;
create temp table rejected_spot (spot tid, reason text);
insert into rejected_spot
select ctid, reject_reason from drives where id = '71000000-0000-4000-8000-000000000020';
select is(
  (save_drive(jsonb_build_object(
     'id', '71000000-0000-4000-8000-000000000020',
     'student_id', '20000000-0000-4000-8000-000000000001',
     'started_at', '2026-06-17T15:00:00Z',
     'ended_at', '2026-06-17T16:00:00Z',
     'tz', 'America/Chicago',
     'source', 'gps',
     'kind', 'practice',
     'notes', 'Parked at school'
   )) ->> 'status'),
  'locked',
  'a retry after rejection returns locked'
);
select is(
  (select status from drives where id = '71000000-0000-4000-8000-000000000020'),
  'rejected',
  'a retry after rejection leaves the drive rejected'
);
select is(
  (select reject_reason = (select reason from rejected_spot)
     from drives where id = '71000000-0000-4000-8000-000000000020'),
  true,
  'a retry after rejection leaves the reject reason'
);
select is(
  (select ctid = (select spot from rejected_spot)
     from drives where id = '71000000-0000-4000-8000-000000000020'),
  true,
  'a retry after rejection does not write the row'
);

-- Keyset: two new rows that share a timestamp still page by id.
select lives_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000016',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-07-01T15:00:00Z',
       'ended_at', '2026-07-01T15:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  'first keyset drive saves'
);
select lives_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000017',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-07-01T16:00:00Z',
       'ended_at', '2026-07-01T16:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  'second keyset drive saves'
);
select is(
  (select count(*)::int from my_drives_since(
      '20000000-0000-4000-8000-000000000001',
      (select updated_at from drives where id = '71000000-0000-4000-8000-000000000016'),
      200,
      '71000000-0000-4000-8000-000000000016'
    ) where id = '71000000-0000-4000-8000-000000000016'),
  0,
  'the keyset cursor does not return the drive it already passed'
);
select is(
  (select count(*)::int from my_drives_since(
      '20000000-0000-4000-8000-000000000001',
      (select updated_at from drives where id = '71000000-0000-4000-8000-000000000016'),
      200,
      '71000000-0000-4000-8000-000000000016'
    ) where id = '71000000-0000-4000-8000-000000000017'),
  1,
  'the next drive with the same updated_at is on the next page'
);

-- Leo's id is not Maya's to reuse. Sam and a stranger cannot read Maya.
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000012');
set local role authenticated;
select lives_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000013',
       'student_id', '20000000-0000-4000-8000-000000000002',
       'started_at', '2026-06-15T18:00:00Z',
       'ended_at', '2026-06-15T18:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  'Leo can save his own drive'
);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011');
set local role authenticated;
select throws_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000013',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-15T18:00:00Z',
       'ended_at', '2026-06-15T18:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  '42501',
  'Drive belongs to another student',
  'Maya cannot reuse Leo''s drive id'
);
select throws_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000018',
       'student_id', '20000000-0000-4000-8000-000000000003',
       'started_at', '2026-06-15T18:00:00Z',
       'ended_at', '2026-06-15T18:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  '42501',
  'Not allowed to log this drive',
  'Maya cannot save a drive for another school'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000032');
set local role authenticated;
select throws_ok(
  $$ select my_drives_since('20000000-0000-4000-8000-000000000001', null, 20) $$,
  'P0002',
  'Student not found',
  'another school cannot pull Maya''s drives'
);
select throws_ok(
  $$ select save_drive(jsonb_build_object(
       'id', '71000000-0000-4000-8000-000000000018',
       'student_id', '20000000-0000-4000-8000-000000000001',
       'started_at', '2026-06-15T18:00:00Z',
       'ended_at', '2026-06-15T18:20:00Z',
       'tz', 'America/Chicago',
       'source', 'gps',
       'kind', 'practice'
     )) $$,
  '42501',
  'Not allowed to log this drive',
  'another school cannot save a drive for Maya'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041');
set local role authenticated;
select throws_ok(
  $$ select my_drives_since('20000000-0000-4000-8000-000000000001', null, 20) $$,
  'P0002',
  'Student not found',
  'a stranger cannot pull Maya''s drives'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select public.save_drive('{}'::jsonb) $$,
  '42501',
  null,
  'anon cannot call save_drive'
);
select throws_ok(
  $$ select public.my_drives_since('20000000-0000-4000-8000-000000000001', null, 20) $$,
  '42501',
  null,
  'anon cannot call my_drives_since'
);
reset role;

select * from finish();
rollback;
