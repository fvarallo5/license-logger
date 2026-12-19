-- Account context and family sign-in without a school role.
begin;
\ir 00_helpers.psql
select no_plan();

-- ---------- each kind of account sees only its own rows ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'staff', 'owner is staff');
select is(jsonb_array_length(my_account_context() -> 'staff'), 1, 'owner has one school');
select is(my_account_context() -> 'staff' -> 0 ->> 'school_id', '10000000-0000-4000-8000-000000000001', 'owner school is Green Light');
select is(my_account_context() -> 'staff' -> 0 ->> 'school_name', 'Green Light Driving', 'owner school name');
select is(my_account_context() -> 'staff' -> 0 ->> 'role', 'owner', 'owner role');
select is(
  my_account_context() -> 'staff' -> 0 -> 'access',
  (select access from school_members where user_id = '00000000-0000-4000-8000-000000000001'),
  'owner access matches the membership'
);
select is(jsonb_array_length(my_account_context() -> 'family'), 0, 'owner has no family links');
select ok((my_account_context() -> 'student') = 'null'::jsonb, 'owner is not a student');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000031'); set local role authenticated;
select is(my_account_context() -> 'staff' -> 0 ->> 'school_id', '10000000-0000-4000-8000-000000000002', 'other owner sees only Blue Line');
select ok((my_account_context() -> 'staff')::text not like '%10000000-0000-4000-8000-000000000001%', 'other owner does not see Green Light');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000002'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'staff', 'instructor is staff');
select is(my_account_context() -> 'staff' -> 0 ->> 'role', 'instructor', 'instructor role');
select is(jsonb_array_length(my_account_context() -> 'family'), 0, 'instructor has no family links');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000011'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'student', 'Maya is a student');
select is(my_account_context() ->> 'student', '20000000-0000-4000-8000-000000000001', 'Maya sees her own profile');
select is(jsonb_array_length(my_account_context() -> 'staff'), 0, 'student has no school role');
select is(jsonb_array_length(my_account_context() -> 'family'), 0, 'student has no family links');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000023'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'family', 'Pat is family');
select is(jsonb_array_length(my_account_context() -> 'staff'), 0, 'Pat has no school role');
select is(jsonb_array_length(my_account_context() -> 'family'), 1, 'Pat is linked to one student');
select is(my_account_context() -> 'family' -> 0 ->> 'student_id', '20000000-0000-4000-8000-000000000006', 'Pat sees Quinn');
select is(my_account_context() -> 'family' -> 0 ->> 'first_name', 'Quinn', 'Pat sees the first name');
select is(my_account_context() -> 'family' -> 0 ->> 'last_name', 'Adler', 'Pat sees the last name');
select is(my_account_context() -> 'family' -> 0 ->> 'school_name', 'Green Light Driving', 'Pat sees the school name');
select is((my_account_context() -> 'family' -> 0 ->> 'can_sign')::boolean, true, 'Pat can sign');
select ok((my_account_context() -> 'student') = 'null'::jsonb, 'Pat is not a student');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000004%', 'Pat does not see Riley');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000001%', 'Pat does not see Maya');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000002%', 'Pat does not see Leo');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000003%', 'Pat does not see Sam');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000005%', 'Pat does not see Noah');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is(jsonb_array_length(my_account_context() -> 'family'), 2, 'Ana sees only her two children');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000006%', 'Ana does not see Quinn');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000003%', 'Ana does not see the other school');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000052'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'family', 'Grace is family with no school');
select ok((my_account_context() -> 'family' -> 0 -> 'school_name') = 'null'::jsonb, 'an independent student has no school name');
select is(my_account_context() -> 'family' -> 0 ->> 'student_id', '20000000-0000-4000-8000-000000000005', 'Grace sees only Noah');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'new', 'a person with no rows is new');
select is(jsonb_array_length(my_account_context() -> 'staff'), 0, 'new account has no schools');
select is(jsonb_array_length(my_account_context() -> 'family'), 0, 'new account has no family links');
select ok((my_account_context() -> 'student') = 'null'::jsonb, 'new account has no student profile');
select set_account_type('staff');
select is(my_account_context() ->> 'account_type', 'new', 'a staff label without a membership is still new');
reset role;

-- ---------- family pending drives: filter, order, keyset, isolation ----------
select pg_temp.login('00000000-0000-4000-8000-000000000023'); set local role authenticated;
select is((select count(*)::int from pending_signoffs()), 2, 'pending_signoffs lists both drives Pat may sign');
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000006')), 2, 'family_pending_drives filters to Quinn');
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000001')), 0, 'Pat cannot list Maya''s drives');
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000003')), 0, 'Pat cannot list another school');
select is(
  (select drive_id from family_pending_drives('20000000-0000-4000-8000-000000000006', null, null, 1)),
  pg_temp.drive('R-1102'),
  'newest pending drive is first'
);
select is(
  (select drive_id from family_pending_drives(
     '20000000-0000-4000-8000-000000000006',
     (select started_at from drives where id = pg_temp.drive('R-1102')),
     pg_temp.drive('R-1102'),
     1)),
  pg_temp.drive('R-1101'),
  'keyset page returns the older drive'
);
select is((select count(*)::int from family_pending_drives(
  '20000000-0000-4000-8000-000000000006',
  (select started_at from drives where id = pg_temp.drive('R-1101')),
  pg_temp.drive('R-1101'))), 0, 'keyset stops after the last drive');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021'); set local role authenticated;
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000006')), 0, 'Ana cannot list Quinn''s drives');
reset role;

-- ---------- a family member with no school role can use the family RPCs ----------
select pg_temp.login('00000000-0000-4000-8000-000000000023'); set local role authenticated;
select ok(student_rule_progress('20000000-0000-4000-8000-000000000006') ? 'requirements', 'family reads progress with no school role');
select throws_ok($$ select student_rule_progress('20000000-0000-4000-8000-000000000003') $$, 'P0002', null, 'progress hides another family''s student');
select ok(request_slot(
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000002',
  '2027-08-01 15:00+00',
  '2027-08-01 16:00+00'
) is not null, 'family with no school role can request a slot');
select throws_ok($$ select request_slot(
  '10000000-0000-4000-8000-000000000002',
  '20000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000031',
  '2027-08-01 17:00+00',
  '2027-08-01 18:00+00') $$, null, null, 'family cannot request a slot for another school');
select is((sign_drive(pg_temp.drive('R-1102'), 'family_account') ->> 'status'), 'signed', 'Pat signs a practice drive');
reset role;

-- ---------- can_sign = false cannot sign or list signable drives ----------
reset role;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000024', 'authenticated', 'authenticated',
        'nosign@family.example', extensions.crypt('LocalOnly-Password1', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"No Sign"}'::jsonb, now(), now());
insert into public.family_links (student_id, user_id, relationship, can_sign)
values ('20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000024', 'parent', false);

select pg_temp.login('00000000-0000-4000-8000-000000000024'); set local role authenticated;
select is((my_account_context() -> 'family' -> 0 ->> 'can_sign')::boolean, false, 'context reports can_sign false');
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000006')), 0, 'can_sign false lists no drives to sign');
select is((select count(*)::int from pending_signoffs()), 0, 'pending_signoffs hides drives they cannot sign');
select throws_ok($$ select sign_drive(pg_temp.drive('R-1101'), 'family_account') $$, '42501', 'Only a linked family member can sign', 'can_sign false cannot sign');
reset role;

-- ---------- redeem, then the same RPCs, still with no school role ----------
select pg_temp.login('00000000-0000-4000-8000-000000000003'); set local role authenticated;
create temporary table inv on commit drop as
  select create_family_invite('20000000-0000-4000-8000-000000000006', 'guardian', 1, 'aunt@family.example') as j;
grant select on inv to authenticated;
reset role;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-000000000025', 'authenticated', 'authenticated',
        'aunt@family.example', extensions.crypt('LocalOnly-Password1', extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Aunt Morales"}'::jsonb, now(), now());

select pg_temp.login('00000000-0000-4000-8000-000000000025'); set local role authenticated;
select is(my_account_context() ->> 'account_type', 'new', 'before redeem the account is new');
select is((redeem_family_invite((select j ->> 'code' from inv)) ->> 'status'), 'ok', 'redeem works with no school role');
select is((select count(user_id)::int from school_members where user_id = '00000000-0000-4000-8000-000000000025'), 0, 'redeem does not add a school role');
select is(my_account_context() ->> 'account_type', 'family', 'after redeem the account is family');
select is(my_account_context() -> 'family' -> 0 ->> 'student_id', '20000000-0000-4000-8000-000000000006', 'redeemed parent sees Quinn');
select ok((my_account_context() -> 'family')::text not like '%20000000-0000-4000-8000-000000000001%', 'redeemed parent does not see Maya');
select is((select count(*)::int from pending_signoffs()), 1, 'pending_signoffs works after redeem');
select is((select count(*)::int from family_pending_drives('20000000-0000-4000-8000-000000000006')), 1, 'one drive is still waiting');
select ok(student_rule_progress('20000000-0000-4000-8000-000000000006') ? 'requirements', 'progress works after redeem');
select ok(request_slot(
  '10000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000002',
  '2027-08-02 15:00+00',
  '2027-08-02 16:00+00'
) is not null, 'request_slot works after redeem');
select is((sign_drive(pg_temp.drive('R-1101'), 'family_account') ->> 'status'), 'signed', 'family_account sign works after redeem');
reset role;

-- ---------- anon ----------
select pg_temp.logout(); set local role anon;
select throws_ok($$ select my_account_context() $$, '42501', null, 'anon cannot read account context');
select throws_ok($$ select * from family_pending_drives('20000000-0000-4000-8000-000000000006') $$, '42501', null, 'anon cannot list family drives');
select throws_ok($$ select redeem_family_invite('LL-AAAA-AA') $$, '42501', null, 'anon cannot redeem');
select throws_ok($$ select sign_drive('70000000-0000-4000-8000-000000000099', 'family_account') $$, '42501', null, 'anon cannot sign');
select throws_ok($$ select * from pending_signoffs() $$, '42501', null, 'anon cannot list sign-offs');
select throws_ok($$ select request_slot('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000002', '2027-08-03 15:00+00', '2027-08-03 16:00+00') $$, '42501', null, 'anon cannot request a slot');
select throws_ok($$ select student_rule_progress('20000000-0000-4000-8000-000000000006') $$, '42501', null, 'anon cannot read progress');
reset role;

select ok(not has_function_privilege('anon', 'public.my_account_context()', 'execute'), 'anon has no execute on my_account_context');
select ok(not has_function_privilege('anon', 'public.family_pending_drives(uuid, timestamptz, uuid, int)', 'execute'), 'anon has no execute on family_pending_drives');

select * from finish();
rollback;
