-- Desk family reminders and per-school notification switches (A14, B08).
begin;
\ir 00_helpers.psql
select no_plan();

-- ---------- defaults ----------
select is(
  (select notify_settings from schools where id = '10000000-0000-4000-8000-000000000001'),
  '{"signoff_reminders": true, "daily_digest": false}'::jsonb,
  'Green Light starts with sign-off reminders on and the daily digest off');
select is(
  (select notify_settings from schools where id = '10000000-0000-4000-8000-000000000002'),
  '{"signoff_reminders": true, "daily_digest": false}'::jsonb,
  'Blue Line gets the same defaults');

-- ---------- update_notify_settings: who may call ----------
set local role anon;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": true}') $$,
  '42501', 'permission denied for function update_notify_settings',
  'anon cannot change notification settings');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": true}') $$,
  '42501', 'Only an owner or admin can change notification settings',
  'front desk cannot change notification settings');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": true}') $$,
  '42501', 'Only an owner or admin can change notification settings',
  'instructor cannot change notification settings');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": true}') $$,
  '42501', 'Only an owner or admin can change notification settings',
  'another school owner cannot change notification settings');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": false}') $$,
  '42501', 'Only an owner or admin can change notification settings',
  'a parent cannot change notification settings');
reset role;

select is(
  (select notify_settings from schools where id = '10000000-0000-4000-8000-000000000001'),
  '{"signoff_reminders": true, "daily_digest": false}'::jsonb,
  'refused calls leave the switches alone');

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"weekly_digest": true}') $$,
  '22023', 'Unknown notification setting.',
  'unknown setting is refused');
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"signoff_reminders": "yes"}') $$,
  '22023', 'Sign-off reminders must be on or off.',
  'sign-off reminders must be a boolean');
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": 1}') $$,
  '22023', 'Daily digest must be on or off.',
  'daily digest must be a boolean');
select throws_ok(
  $$ select update_notify_settings('10000000-0000-4000-8000-000000000001', '[]'::jsonb) $$,
  '22023', 'Notification settings must be an object.',
  'an array is refused');
select is(
  update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": true}'),
  '{"daily_digest": true, "signoff_reminders": true}'::jsonb,
  'owner can turn the daily digest on without turning reminders off');
reset role;

select throws_ok(
  $$ update schools set notify_settings = '{"signoff_reminders": true}'::jsonb
      where id = '10000000-0000-4000-8000-000000000001' $$,
  '23514', null,
  'a direct write still has to keep both switches');

update public.school_members
   set role = 'admin',
       access = private.school_normalize_access('admin', '{}')
 where school_id = '10000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000004';

select pg_temp.login('00000000-0000-4000-8000-000000000004'); set local role authenticated;
select is(
  update_notify_settings('10000000-0000-4000-8000-000000000001', '{"daily_digest": false, "signoff_reminders": true}'),
  '{"signoff_reminders": true, "daily_digest": false}'::jsonb,
  'an admin can change notification settings');
reset role;

-- ---------- remind_family: who may call ----------
set local role anon;
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1018')) $$,
  '42501', 'permission denied for function remind_family',
  'anon cannot remind a family');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1018')) $$,
  '42501', 'Not allowed',
  'instructor cannot remind a family');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1018')) $$,
  '42501', 'Not allowed',
  'a parent cannot remind a family');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1018')) $$,
  '42501', 'Not allowed',
  'another school cannot remind this family');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000099') $$,
  '42501', 'Not allowed',
  'a missing drive is refused without saying it is missing');
select throws_ok(
  $$ select remind_family(pg_temp.drive('N-1021')) $$,
  '42501', 'Not allowed',
  'an independent student has no desk to remind');
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1013')) $$,
  'P0002', 'Only a drive waiting for a signature can be reminded.',
  'a signed drive cannot be reminded');
reset role;

-- Front desk without Students access is not desk staff.
update public.school_members
   set access = access || '{"students": false}'::jsonb
 where school_id = '10000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000003';
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select remind_family(pg_temp.drive('D-1018')) $$,
  '42501', 'Not allowed',
  'front desk without Students access cannot remind');
reset role;
update public.school_members
   set access = private.school_normalize_access('front_desk', '{}')
 where school_id = '10000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000003';

-- ---------- a fresh pending drive: trigger, then one desk reminder ----------
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, night_minutes, tz)
values ('70000000-0000-4000-8000-000000000081', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 60, 10, 'America/Chicago');
reset role;

select is(
  (select count(*)::int from private.notification_outbox
    where kind = 'drive_pending'
      and channel = 'email'
      and payload ->> 'drive_id' = '70000000-0000-4000-8000-000000000081'
      and idempotency_key not like 'drive_pending:manual:%'),
  2, 'finishing the drive still queues both parents');

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select is(
  remind_family('70000000-0000-4000-8000-000000000081'),
  2, 'front desk queues a reminder to both parents who can sign');
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000081') $$,
  '54000', 'A reminder was already sent for this drive. Wait 24 hours, then try again.',
  'a second reminder inside 24 hours is refused');
reset role;

select is(
  (select count(*)::int from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000081:%'),
  2, 'one manual row per parent');
select ok(
  (select bool_and(kind = 'drive_pending' and next_attempt_at <= now()
                    and (payload ->> 'minutes')::int = 60
                    and payload ->> 'student_id' = '20000000-0000-4000-8000-000000000001')
     from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000081:%'),
  'manual rows are drive_pending emails due now');

update private.notification_outbox
   set created_at = now() - interval '23 hours'
 where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000081:%';
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000081') $$,
  '54000', 'A reminder was already sent for this drive. Wait 24 hours, then try again.',
  '23 hours is still too soon');
reset role;

update private.notification_outbox
   set created_at = now() - interval '25 hours'
 where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000081:%';
select pg_temp.login('00000000-0000-4000-8000-000000000004'); set local role authenticated;
select is(
  remind_family('70000000-0000-4000-8000-000000000081'),
  2, 'an admin can remind again after 24 hours');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000081:%'),
  4, 'the later reminder is a new email, not a rewrite of the first');

-- ---------- who receives it ----------
update public.family_links
   set can_sign = false
 where student_id = '20000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000022';
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('70000000-0000-4000-8000-000000000082', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 45, 'America/Chicago');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select is(
  remind_family('70000000-0000-4000-8000-000000000082'),
  1, 'a parent who cannot sign is left out');
reset role;
select is(
  (select to_user_id from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000082:%'),
  '00000000-0000-4000-8000-000000000021'::uuid,
  'the parent who can sign is the one queued');

update public.family_links
   set can_sign = true
 where student_id = '20000000-0000-4000-8000-000000000001'
   and user_id = '00000000-0000-4000-8000-000000000022';
update public.profiles
   set notify_email = false
 where id = '00000000-0000-4000-8000-000000000021';
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('70000000-0000-4000-8000-000000000083', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 30, 'America/Chicago');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  remind_family('70000000-0000-4000-8000-000000000083'),
  1, 'a parent who turned email off is left out');
reset role;
select is(
  (select to_user_id from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000083:%'),
  '00000000-0000-4000-8000-000000000022'::uuid,
  'the parent who still wants email is queued');
update public.profiles set notify_email = true where id = '00000000-0000-4000-8000-000000000021';

-- ---------- other drive kinds, and another school ----------
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
insert into drives (id, student_id, kind, source, status, started_at, ended_at, duration_minutes, tz)
values ('70000000-0000-4000-8000-000000000084', '20000000-0000-4000-8000-000000000001',
        'lesson', 'instructor', 'pending', now() - interval '1 hour', now(), 60, 'America/Chicago');
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000084') $$,
  'P0002', 'Family reminders are for practice drives.',
  'a lesson drive is not a family reminder');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where payload ->> 'drive_id' = '70000000-0000-4000-8000-000000000084'),
  0, 'a lesson queues no family email');

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, tz)
values ('70000000-0000-4000-8000-000000000085', '20000000-0000-4000-8000-000000000001',
        'in_progress', now(), 'America/Chicago');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000085') $$,
  'P0002', 'Only a drive waiting for a signature can be reminded.',
  'a drive still in progress cannot be reminded');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000032'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('70000000-0000-4000-8000-000000000086', '20000000-0000-4000-8000-000000000003', 'pending',
        now() - interval '1 hour', now(), 60, 'America/Chicago');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000086') $$,
  '42501', 'Not allowed',
  'Green Light cannot remind a Blue Line drive');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where idempotency_key like 'drive_pending:manual:70000000-0000-4000-8000-000000000086:%'),
  0, 'the refused cross-school call queues nothing');

-- ---------- reminders switched off ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(
  (update_notify_settings('10000000-0000-4000-8000-000000000001', '{"signoff_reminders": false}')
     ->> 'signoff_reminders')::boolean,
  false, 'owner turns sign-off reminders off');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('70000000-0000-4000-8000-000000000087', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 60, 'America/Chicago');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where payload ->> 'drive_id' = '70000000-0000-4000-8000-000000000087'),
  0, 'the automatic reminder stays quiet when the switch is off');

select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
select throws_ok(
  $$ select remind_family('70000000-0000-4000-8000-000000000087') $$,
  'P0001', 'Sign-off reminders are off for this school.',
  'desk cannot remind while the switch is off');
reset role;

-- The other school is unchanged, so its own switch still allows a reminder.
select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select is(
  remind_family('70000000-0000-4000-8000-000000000086'),
  0, 'Blue Line can still call; this student has no family to email');
reset role;

select * from finish();
rollback;
