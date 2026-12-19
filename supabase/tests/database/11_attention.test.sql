-- Needs Attention: role limits, counts, and index use on the seed.
begin;
\ir 00_helpers.psql
select no_plan();

-- Green Light, Blue Line, and the people this file talks about.
-- 10000000-0000-4000-8000-000000000001  Green Light
-- 10000000-0000-4000-8000-000000000002  Blue Line
-- 00000000-0000-4000-8000-000000000001  Dana, owner
-- 00000000-0000-4000-8000-000000000002  Jordan, instructor
-- 00000000-0000-4000-8000-000000000003  Priya, front desk, no pay access
-- 00000000-0000-4000-8000-000000000004  Alex, the other instructor
-- 00000000-0000-4000-8000-000000000031  Morgan, Blue Line owner
-- 00000000-0000-4000-8000-000000000021  Ana, parent, no school role

create or replace function pg_temp.kind_total(p_school uuid, p_kind text)
returns int
language sql
stable
security invoker
set search_path = public
as $$
  select total from public.attention_counts(p_school) where kind = p_kind;
$$;

create or replace function pg_temp.kind_rows(p_school uuid, p_kind text)
returns int
language sql
stable
security invoker
set search_path = public
as $$
  select count(*)::int
    from public.attention_items(p_school, 200)
   where kind = p_kind;
$$;

create or replace function pg_temp.has_row(p_school uuid, p_kind text, p_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
      from public.attention_items(p_school, 200)
     where kind = p_kind
       and entity_id = p_id
  );
$$;

select ok(
  not (
    select p.prosecdef
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'attention_items'
  ),
  'attention_items is security invoker'
);
select ok(
  not (
    select p.prosecdef
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'attention_counts'
  ),
  'attention_counts is security invoker'
);
select ok(
  not has_function_privilege('anon', 'public.attention_items(uuid, integer)', 'execute'),
  'anon cannot execute attention_items'
);
select ok(
  not has_function_privilege('anon', 'public.attention_counts(uuid)', 'execute'),
  'anon cannot execute attention_counts'
);
select ok(
  has_function_privilege('authenticated', 'public.attention_items(uuid, integer)', 'execute'),
  'authenticated can execute attention_items'
);

-- ---------- owner sees one of each kind, and counts match the rows ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;

select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_school'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'drive_waiting_school'), 'owner: drive_waiting_school count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_family'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'drive_waiting_family'), 'owner: drive_waiting_family count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'request_new'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'request_new'), 'owner: request_new count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_unmarked'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'lesson_unmarked'), 'owner: lesson_unmarked count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_no_car'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'lesson_no_car'), 'owner: lesson_no_car count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), 'owner: staff_license_expiring count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'car_due'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'car_due'), 'owner: car_due count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 'owner: invoice_overdue count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'student_milestone'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'student_milestone'), 'owner: student_milestone count matches rows');

select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_school'), 2, 'owner sees both lesson drives');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_family'), 5, 'owner sees the five old practice drives');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'request_new'), 2, 'owner sees both booking requests');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_unmarked'), 3, 'owner sees the October lesson and both new unmarked lessons');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_no_car'), 2, 'owner sees both lessons with no car');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), 2, 'owner sees both expiring licenses');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'car_due'), 2, 'owner sees both cars that are due');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 2, 'owner sees both overdue invoices');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'student_milestone'), 2, 'owner sees both students near a state total');

select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000001'), 'owner sees Casey''s lesson drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000002'), 'owner sees Drew''s lesson drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('D-1018')), 'owner sees Maya''s old practice drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('D-1019')), 'owner sees Leo''s old practice drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'invoice_overdue', '61000000-0000-4000-8000-000000000001'), 'owner sees the September invoice');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'invoice_overdue', '61000000-0000-4000-8000-000000000002'), 'owner sees the relative overdue invoice');
select is(
  (select jsonb_array_length(args -> 'requirements')
     from attention_items('10000000-0000-4000-8000-000000000001', 200)
    where kind = 'student_milestone'
      and entity_id = '20000000-0000-4000-8000-000000000007'),
  1,
  'Casey is within 2 hours of the state total only'
);
select is(
  (select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001')),
  (select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 50)),
  'the default limit is 50'
);
select is((select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 1)), 1, 'a limit of 1 returns one row');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 2, 'counts stay full when the list is limited');
select is(
  (select coalesce(sum(total), 0)::int from attention_counts('10000000-0000-4000-8000-000000000001')),
  (select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 200)),
  'owner: the badge total equals the list'
);
select is((select count(*)::int from attention_counts('10000000-0000-4000-8000-000000000001')), 9, 'counts returns every kind');
reset role;

-- ---------- instructor sees only their own lessons and students ----------
select pg_temp.login('00000000-0000-4000-8000-000000000002');
set local role authenticated;

select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_school'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'drive_waiting_school'), 'instructor: drive_waiting_school count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'drive_waiting_family'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'drive_waiting_family'), 'instructor: drive_waiting_family count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'request_new'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'request_new'), 'instructor: request_new count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_unmarked'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'lesson_unmarked'), 'instructor: lesson_unmarked count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'lesson_no_car'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'lesson_no_car'), 'instructor: lesson_no_car count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), 'instructor: staff_license_expiring count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'car_due'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'car_due'), 'instructor: car_due count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 'instructor: invoice_overdue count matches rows');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'student_milestone'), pg_temp.kind_rows('10000000-0000-4000-8000-000000000001', 'student_milestone'), 'instructor: student_milestone count matches rows');

select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000001'), 'instructor sees their lesson drive');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000002'), 'instructor does not see the other lesson drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('D-1018')), 'instructor sees their student''s practice drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('D-1017')), 'instructor sees Maya''s other old practice drive');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('D-1019')), 'instructor does not see an unassigned student''s drive');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_family', pg_temp.drive('R-1101')), 'instructor does not see Quinn''s drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'request_new', '73000000-0000-4000-8000-000000000001'), 'instructor sees their booking request');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'request_new', '73000000-0000-4000-8000-000000000002'), 'instructor does not see the other booking request');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'lesson_unmarked', '50000000-0000-4000-8000-000000000011'), 'instructor sees their unmarked lesson');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'lesson_unmarked', '50000000-0000-4000-8000-000000000001'), 'instructor sees the October lesson');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'lesson_unmarked', '50000000-0000-4000-8000-000000000013'), 'instructor does not see the other unmarked lesson');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'lesson_no_car', '50000000-0000-4000-8000-000000000012'), 'instructor sees their lesson with no car');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'lesson_no_car', '50000000-0000-4000-8000-000000000014'), 'instructor does not see the other lesson with no car');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'staff_license_expiring', '00000000-0000-4000-8000-000000000002'), 'instructor sees their own license');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'staff_license_expiring', '00000000-0000-4000-8000-000000000004'), 'instructor does not see the other license');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'car_due', '12000000-0000-4000-8000-000000000001'), 'instructor sees the car assigned to them');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'car_due', '12000000-0000-4000-8000-000000000003'), 'instructor does not see the other car');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 0, 'instructor sees no invoices');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'student_milestone', '20000000-0000-4000-8000-000000000007'), 'instructor sees their student near a state total');
select ok(not pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'student_milestone', '20000000-0000-4000-8000-000000000008'), 'instructor does not see the other student');
reset role;

-- ---------- front desk without pay access ----------
select pg_temp.login('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'invoice_overdue'), 0, 'front desk without pay access sees no invoices');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000001'), 'front desk sees Jordan''s lesson drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'drive_waiting_school', '71000000-0000-4000-8000-000000000002'), 'front desk sees Alex''s lesson drive');
select ok(pg_temp.has_row('10000000-0000-4000-8000-000000000001', 'car_due', '12000000-0000-4000-8000-000000000003'), 'front desk sees every due car');
select is(pg_temp.kind_total('10000000-0000-4000-8000-000000000001', 'staff_license_expiring'), 2, 'front desk sees both licenses');
reset role;

-- ---------- another school, a parent, and a stranger ----------
select pg_temp.login('00000000-0000-4000-8000-000000000031');
set local role authenticated;
select is((select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 200)), 0, 'another school sees no rows');
select is((select coalesce(sum(total), 0)::int from attention_counts('10000000-0000-4000-8000-000000000001')), 0, 'another school''s counts are zero');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select ok(
  exists (
    select 1 from invoices
     where id = '61000000-0000-4000-8000-000000000001'
  ),
  'a parent can read their own invoice through RLS'
);
select is((select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 200)), 0, 'a parent gets no attention rows');
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041');
set local role authenticated;
select is((select count(*)::int from attention_items('10000000-0000-4000-8000-000000000001', 200)), 0, 'a person with no school sees no rows');
reset role;

-- ---------- anon ----------
select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select * from attention_items('10000000-0000-4000-8000-000000000001', 10) $$,
  '42501', null, 'anon cannot list attention'
);
select throws_ok(
  $$ select * from attention_counts('10000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot count attention'
);
reset role;

-- ---------- explain ----------
-- A one-page seed table is cheaper to scan in order than through an index.
-- Raising seq_page_cost makes a sequential read the expensive choice, so the
-- plan has to use the attention indexes when they can serve the filters.
-- SET search_path stops the planner from inlining attention_items, so EXPLAIN
-- of the call is only a Function Scan. Plan the SQL body itself, as the owner,
-- with RLS still on.
create or replace function pg_temp.attention_plan()
returns setof text
language plpgsql
security invoker
set search_path = public
as $$
declare
  body text;
  r record;
begin
  select p.prosrc
    into body
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and p.proname = 'attention_rows';
  if body is null then
    raise exception 'could not read private.attention_rows';
  end if;
  body := replace(
    body,
    'p_school_id',
    $s$'10000000-0000-4000-8000-000000000001'::uuid$s$
  );
  body := regexp_replace(body, ';\s*$', '');
  for r in execute 'explain ' || body
  loop
    return next r."QUERY PLAN";
  end loop;
end;
$$;

select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;
set local seq_page_cost = 100;
set local random_page_cost = 1.1;

create temporary table attention_plan as
select pg_temp.attention_plan() as line;

select is(
  (select coalesce(string_agg(line, E'\n'), '')
     from attention_plan
    where line ~ '(Parallel )?Seq Scan on (public\.)?(drives|lessons)( |$)'),
  '',
  'explain does not sequentially scan drives or lessons'
);
select is(
  case
    when exists (select 1 from attention_plan where line ~ 'drives_attention_') then 'index'
    else (select string_agg(line, E'\n') from attention_plan)
  end,
  'index',
  'explain uses a drives attention index'
);
select is(
  case
    when exists (select 1 from attention_plan where line ~ 'lessons_attention_') then 'index'
    else (select string_agg(line, E'\n') from attention_plan)
  end,
  'index',
  'explain uses a lessons attention index'
);

select * from finish();
rollback;
