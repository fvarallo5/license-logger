-- Desk search: school scope, instructor students, anon, and trigram plans.
begin;
\ir 00_helpers.psql
select no_plan();

-- Green Light, Blue Line, and the people this file talks about.
-- 10000000-0000-4000-8000-000000000001  Green Light
-- 10000000-0000-4000-8000-000000000002  Blue Line
-- 00000000-0000-4000-8000-000000000001  Dana, owner
-- 00000000-0000-4000-8000-000000000002  Jordan, instructor (Maya, Casey)
-- 00000000-0000-4000-8000-000000000003  Priya, front desk
-- 00000000-0000-4000-8000-000000000004  Alex, instructor (Drew)
-- 00000000-0000-4000-8000-000000000031  Morgan, Blue Line owner
-- 00000000-0000-4000-8000-000000000021  Ana, parent, no school role
-- 00000000-0000-4000-8000-000000000041  stranger

select is(
  (select n.nspname
     from pg_extension e
     join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_trgm'),
  'extensions',
  'pg_trgm is in the extensions schema'
);

select is(
  private.desk_like_pattern('a_b%c\d'),
  '%a\_b\%c\\d%',
  'like pattern escapes backslash, percent, and underscore'
);

select ok(
  not (
    select p.prosecdef
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'desk_search'
  ),
  'desk_search is security invoker'
);
select ok(
  not has_function_privilege('anon', 'public.desk_search(uuid, text, integer)', 'execute'),
  'anon cannot execute desk_search'
);
select ok(
  has_function_privilege('authenticated', 'public.desk_search(uuid, text, integer)', 'execute'),
  'authenticated can execute desk_search'
);
select ok(
  not has_function_privilege('anon', 'private.desk_like_pattern(text)', 'execute'),
  'anon cannot execute the like-pattern helper'
);

-- ---------- owner sees this school, and wildcards stay literal ----------
select pg_temp.login('00000000-0000-4000-8000-000000000001');
set local role authenticated;

select results_eq(
  $$ select title from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez') order by title $$,
  $$ values ('Leo Lopez'::text), ('Maya Lopez') $$,
  'owner finds both Lopez students, and the default limit is used'
);
select results_eq(
  $$ select title || ' ' || subtitle
       from desk_search('10000000-0000-4000-8000-000000000001', 'casey7', 20) $$,
  $$ values ('Casey Nguyen CASEY7'::text) $$,
  'join code search ignores case'
);
select results_eq(
  $$ select title || ' ' || subtitle
       from desk_search('10000000-0000-4000-8000-000000000001', 'ana@family.example', 20) $$,
  $$ values ('Maya Lopez ana@family.example'::text) $$,
  'parent email search returns the student'
);
select results_eq(
  $$ select title || ' ' || subtitle
       from desk_search('10000000-0000-4000-8000-000000000001', 'Civic', 20) $$,
  $$ values ('Red Civic LRN-4821'::text) $$,
  'car name search returns the plate'
);
select results_eq(
  $$ select title || ' ' || subtitle
       from desk_search('10000000-0000-4000-8000-000000000001', '2290', 20) $$,
  $$ values ('Blue Corolla LRN-2290'::text) $$,
  'plate search returns the car'
);
select results_eq(
  $$ select kind || ' ' || title
       from desk_search('10000000-0000-4000-8000-000000000001', 'Jordan', 20)
      where kind = 'staff' $$,
  $$ values ('staff Jordan Hale'::text) $$,
  'staff search returns the member'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez', 1)),
  1,
  'a limit of 1 returns one row'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'a', 20)),
  0,
  'one character returns nothing'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', '  a  ', 20)),
  0,
  'spaces around one character still count as one character'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', '%%', 20)),
  0,
  'a percent sign is not a match-everything pattern'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', '__', 20)),
  0,
  'underscores are not a match-everything pattern'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'L%o', 20)),
  0,
  'a wildcard typed in the middle stays literal'
);
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000002', 'Sam', 20)),
  0,
  'owner of Green Light sees nothing from Blue Line'
);
reset role;

-- ---------- instructor sees only their students; staff and cars stay school-wide ----------
select pg_temp.login('00000000-0000-4000-8000-000000000002');
set local role authenticated;
select results_eq(
  $$ select title
       from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez', 20)
      where kind = 'student'
      order by title $$,
  $$ values ('Maya Lopez'::text) $$,
  'instructor finds their Lopez student and not the unassigned one'
);
select is(
  (select count(*)::int
     from desk_search('10000000-0000-4000-8000-000000000001', 'Drew', 20)
    where kind = 'student'),
  0,
  'instructor does not find the other instructor''s student'
);
select is(
  (select count(*)::int
     from desk_search('10000000-0000-4000-8000-000000000001', 'Sam', 20)),
  0,
  'instructor sees nothing from the other school'
);
select ok(
  exists (
    select 1
      from desk_search('10000000-0000-4000-8000-000000000001', 'Alex', 20)
     where kind = 'staff' and title = 'Alex Rivera'
  ),
  'instructor can find another staff member by name'
);
select ok(
  exists (
    select 1
      from desk_search('10000000-0000-4000-8000-000000000001', 'Civic', 20)
     where kind = 'car' and title = 'Red Civic'
  ),
  'instructor can find a school car'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000004');
set local role authenticated;
select results_eq(
  $$ select title
       from desk_search('10000000-0000-4000-8000-000000000001', 'Drew', 20)
      where kind = 'student' $$,
  $$ values ('Drew Patel'::text) $$,
  'the other instructor finds their own student'
);
select is(
  (select count(*)::int
     from desk_search('10000000-0000-4000-8000-000000000001', 'Maya', 20)
    where kind = 'student'),
  0,
  'the other instructor does not find Jordan''s student'
);
reset role;

-- ---------- front desk sees the whole roster ----------
select pg_temp.login('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select results_eq(
  $$ select title
       from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez', 20)
      where kind = 'student'
      order by title $$,
  $$ values ('Leo Lopez'::text), ('Maya Lopez') $$,
  'front desk finds every Lopez student'
);
reset role;

-- ---------- another school, a parent, and a stranger ----------
select pg_temp.login('00000000-0000-4000-8000-000000000031');
set local role authenticated;
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez', 20)),
  0,
  'another school sees no Green Light rows'
);
select ok(
  exists (
    select 1
      from desk_search('10000000-0000-4000-8000-000000000002', 'Carter', 20)
     where kind = 'student' and title = 'Sam Carter'
  ),
  'Blue Line owner finds their own student'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000021');
set local role authenticated;
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'Maya', 20)),
  0,
  'a parent with no school role gets nothing'
);
reset role;

select pg_temp.login('00000000-0000-4000-8000-000000000041');
set local role authenticated;
select is(
  (select count(*)::int from desk_search('10000000-0000-4000-8000-000000000001', 'Maya', 20)),
  0,
  'a stranger gets nothing'
);
reset role;

select pg_temp.logout();
set local role anon;
select throws_ok(
  $$ select * from desk_search('10000000-0000-4000-8000-000000000001', 'Lopez', 10) $$,
  '42501', null, 'anon cannot search'
);
reset role;

-- ---------- explain ----------
-- A one-page seed is cheaper to read in order than through an index.
-- Raising seq_page_cost makes that sequential read the expensive choice.
-- ILIKE is not leakproof, so forced RLS will not let an authenticated plan
-- use these indexes. Plan the function body as the bypassrls role that owns
-- the tables. The school filter sits outside each lookup, which is what lets
-- the trigram index win over the school_id index on this seed.
create or replace function pg_temp.desk_search_plan()
returns setof text
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  body text;
  r record;
begin
  select p.prosrc
    into body
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'desk_search';
  if body is null then
    raise exception 'could not read public.desk_search';
  end if;
  body := replace(
    body,
    'p_school_id',
    $s$'10000000-0000-4000-8000-000000000001'::uuid$s$
  );
  body := replace(body, 'p_limit', '20');
  body := replace(body, 'p_q', $s$'Lopez'$s$);
  body := regexp_replace(body, ';\s*$', '');
  for r in execute 'explain ' || body
  loop
    return next r."QUERY PLAN";
  end loop;
end;
$$;

reset role;
set local seq_page_cost = 100;
set local random_page_cost = 1.1;
set local enable_seqscan = off;

create temporary table desk_search_plan as
select pg_temp.desk_search_plan() as line;

select is(
  (select coalesce(string_agg(line, E'\n'), '')
     from desk_search_plan
    where line ~ '(Parallel )?Seq Scan on (public\.)?(students|student_contacts|profiles|cars)( |$)'),
  '',
  'explain does not sequentially scan the searched tables'
);

select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'students_name_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the student name trigram index'
);
select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'students_join_code_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the join code trigram index'
);
select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'student_contacts_email_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the parent email trigram index'
);
select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'profiles_full_name_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the staff name trigram index'
);
select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'cars_name_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the car name trigram index'
);
select is(
  case
    when exists (select 1 from desk_search_plan where line ~ 'cars_plate_trgm_idx') then 'index'
    else (select string_agg(line, E'\n') from desk_search_plan)
  end,
  'index',
  'explain uses the plate trigram index'
);

select * from finish();
rollback;
