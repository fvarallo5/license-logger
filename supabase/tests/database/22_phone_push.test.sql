-- Phone tokens, notification preferences, and the three phone notices.
begin;
\ir 00_helpers.psql
select no_plan();

-- ---------- tokens: own row only ----------
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select ok(register_device_token('ios', 'ana-phone-token-0001') is not null, 'Ana registers her phone');
select is(
  register_device_token('ios', 'ana-phone-token-0001'),
  (select id from device_push_tokens where token = 'ana-phone-token-0001'),
  'registering the same token again keeps one row');
select throws_ok(
  $$ select register_device_token('web', 'ana-phone-token-0001') $$,
  '22023', 'Platform must be ios or android.',
  'web tokens stay on register_web_push');
select lives_ok(
  $$ select unregister_device_token('ios', 'ana-phone-token-0001') $$,
  'Ana removes her phone');
select is((select count(*)::int from device_push_tokens where token = 'ana-phone-token-0001'), 0, 'the token is gone');
select lives_ok($$ select register_device_token('android', 'ana-phone-token-0002') $$, 'Ana registers again');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000032'); set local role authenticated;
select is((select count(*)::int from device_push_tokens), 0, 'another school cannot read the token');
select throws_ok(
  $$ insert into device_push_tokens (user_id, platform, token)
     values ('00000000-0000-4000-8000-000000000021', 'ios', 'stolen-token-0001') $$,
  '42501', null,
  'another school cannot insert a token for Ana');
select lives_ok(
  $$ select unregister_device_token('android', 'ana-phone-token-0002') $$,
  'unregister only removes the caller''s own token');
reset role;
select is(
  (select count(*)::int from device_push_tokens where token = 'ana-phone-token-0002'),
  1, 'Ana''s token is still there');

set local role anon;
select throws_ok(
  $$ select register_device_token('ios', 'anon-token-0001') $$,
  '42501', null, 'anon cannot register a token');
select throws_ok(
  $$ select unregister_device_token('ios', 'ana-phone-token-0002') $$,
  '42501', null, 'anon cannot remove a token');
select throws_ok(
  $$ select my_notification_preferences() $$,
  '42501', null, 'anon cannot read notification preferences');
reset role;

-- ---------- preferences ----------
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is((my_notification_preferences() ->> 'drive_pending')::boolean, true, 'a new account hears about drives to sign');
select is(
  (set_notification_preferences('{"drive_pending": false}'::jsonb) ->> 'drive_pending')::boolean,
  false, 'Ana turns drives-to-sign off');
select is((my_notification_preferences() ->> 'drive_result')::boolean, true, 'the other types stay on');
select throws_ok(
  $$ select set_notification_preferences('{"daily_digest": true}'::jsonb) $$,
  '22023', 'Unknown notification setting.',
  'unknown preference keys are refused');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000032'); set local role authenticated;
select is((select count(*)::int from notification_preferences), 0, 'another school cannot read Ana''s preferences');
select is((my_notification_preferences() ->> 'drive_pending')::boolean, true, 'Sam still has the defaults');
select throws_ok(
  $$ insert into notification_preferences (user_id, drive_pending)
     values ('00000000-0000-4000-8000-000000000021', true) $$,
  '42501', null,
  'another school cannot insert Ana''s preferences');
select lives_ok(
  $$ update notification_preferences set drive_pending = true
      where user_id = '00000000-0000-4000-8000-000000000021' $$,
  'an update that cannot see the row changes nothing');
reset role;
select is(
  (select drive_pending from notification_preferences
    where user_id = '00000000-0000-4000-8000-000000000021'),
  false, 'Ana''s preference stays off');

-- ---------- drive waiting for sign-off ----------
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('90000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 60, 'America/Chicago');
reset role;

select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'drive_pending'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a1'),
  1, 'turning drives-to-sign off leaves Ana out');
select is(
  (select to_user_id from private.notification_outbox
    where channel = 'phone' and kind = 'drive_pending'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a1'),
  '00000000-0000-4000-8000-000000000022'::uuid,
  'Carlos still gets the phone notice');
select ok(
  (select next_attempt_at <= now() from private.notification_outbox
    where channel = 'phone' and kind = 'drive_pending'
      and to_user_id = '00000000-0000-4000-8000-000000000022'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a1'),
  'the phone notice is due now');
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'email' and kind = 'drive_pending'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a1'),
  2, 'both parents still get the email');

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select set_notification_preferences('{"drive_pending": true}'::jsonb);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('90000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 40, 'America/Chicago');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'drive_pending'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a2'),
  2, 'both parents get a phone notice when the type is on');

-- ---------- sign-off ----------
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is(
  (sign_drive('90000000-0000-4000-8000-0000000000a2', 'family_account') ->> 'status'),
  'signed', 'Ana signs the drive');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'drive_signed'
      and to_user_id = '00000000-0000-4000-8000-000000000011'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a2'),
  1, 'Maya gets a phone notice that the drive was signed');
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'drive_signed'
      and to_user_id = '00000000-0000-4000-8000-000000000021'),
  0, 'the person who signed is not notified');
select is(
  (select payload ->> 'route' from private.notification_outbox
    where channel = 'phone' and kind = 'drive_signed'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a2'),
  'drive', 'the signed notice opens the drive');

-- ---------- rejection, then the type turned off ----------
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select lives_ok(
  $$ select reject_drive('90000000-0000-4000-8000-0000000000a1', 'Wrong day logged') $$,
  'Ana sends the drive back');
reset role;
select is(
  (select payload ->> 'reason' from private.notification_outbox
    where channel = 'phone' and kind = 'drive_rejected'
      and to_user_id = '00000000-0000-4000-8000-000000000011'),
  'Wrong day logged', 'Maya''s phone hears why the drive was sent back');

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select set_notification_preferences('{"drive_result": false}'::jsonb);
insert into drives (id, student_id, status, started_at, ended_at, duration_minutes, tz)
values ('90000000-0000-4000-8000-0000000000a3', '20000000-0000-4000-8000-000000000001', 'pending',
        now() - interval '1 hour', now(), 30, 'America/Chicago');
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select reject_drive('90000000-0000-4000-8000-0000000000a3', 'Try that road again');
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'drive_rejected'
      and payload ->> 'drive_id' = '90000000-0000-4000-8000-0000000000a3'),
  0, 'turning sign-offs and rejections off stops the phone notice');

-- ---------- family invite ----------
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
create temporary table phone_inv on commit drop as
  select create_family_invite(
    '20000000-0000-4000-8000-000000000001', 'guardian', 1, 'grace@family.example'
  ) as j;
grant select on phone_inv to authenticated;
reset role;
select is(
  (select to_user_id from private.notification_outbox
    where channel = 'phone' and kind = 'family_invite'
      and payload ->> 'invite_id' = (select j ->> 'invite_id' from phone_inv)),
  '00000000-0000-4000-8000-000000000052'::uuid,
  'Grace''s phone hears about the invite');
select is(
  (select payload ->> 'route' from private.notification_outbox
    where channel = 'phone' and kind = 'family_invite'
      and payload ->> 'invite_id' = (select j ->> 'invite_id' from phone_inv)),
  'invite', 'the invite notice opens the invite');
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'family_invite'
      and payload::text like '%' || (select j ->> 'code' from phone_inv) || '%'),
  0, 'the invite code is not in the phone notice');

select pg_temp.login('00000000-0000-4000-8000-000000000052'); set local role authenticated;
select set_notification_preferences('{"family_invite": false}'::jsonb);
reset role;
select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select create_family_invite(
  '20000000-0000-4000-8000-000000000001', 'guardian', 1, 'grace@family.example'
);
reset role;
select is(
  (select count(*)::int from private.notification_outbox
    where channel = 'phone' and kind = 'family_invite'
      and to_user_id = '00000000-0000-4000-8000-000000000052'),
  1, 'turning family invites off stops the next one');

-- ---------- send-time stop, and the worker can see the phone row ----------
select is(
  (select count(*)::int from public.svc_phone_tokens('00000000-0000-4000-8000-000000000021', 'drive_pending')),
  1, 'the sender still sees Ana''s token while the type is on');
select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select set_notification_preferences('{"drive_pending": false}'::jsonb);
reset role;
select is(
  (select count(*)::int from public.svc_phone_tokens('00000000-0000-4000-8000-000000000021', 'drive_pending')),
  0, 'turning the type off stops the send even if a token is registered');

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select throws_ok(
  $$ select * from svc_phone_tokens('00000000-0000-4000-8000-000000000021', 'drive_pending') $$,
  '42501', null, 'the app cannot list tokens for the sender');
reset role;

select is(
  (select channel from public.svc_claim_notifications(20)
    where kind = 'family_invite' and to_user_id = '00000000-0000-4000-8000-000000000052'),
  'phone', 'the worker claims the family invite as a phone notice');

select * from finish();
rollback;
