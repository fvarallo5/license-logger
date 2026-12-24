-- Dry run: upcoming lessons for family and students (20261223220000_my_upcoming_lessons.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.my_upcoming_lessons(uuid).
-- Drops: nothing.
-- Replaces: that function if this file is applied twice (create or replace).
-- Grants: execute to authenticated only. Execute is revoked from public and anon.
-- Tables: none.

begin;

-- M05: parents can see upcoming school lessons. The lessons table is staff-only
-- under RLS, and the family web page still shows an empty card. This function
-- is the read the phone (and later the web) can call. No new tables.
--
-- Returns booked, confirmed, and in-lesson rows that have not ended, soonest
-- first. Cancelled, taught, and blocked time stay out. The caller must be
-- able to view the student (themself, an active family link, or the school).

create or replace function public.my_upcoming_lessons(p_student_id uuid)
returns table (
  lesson_id uuid,
  start_at timestamptz,
  end_at timestamptz,
  kind text,
  status text,
  meet text,
  topic text,
  pickup text,
  instructor_name text,
  timezone text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_student_id is null or not private.can_view_student(p_student_id) then
    raise exception 'Student not found' using errcode = 'P0002';
  end if;

  return query
  select l.id,
         l.start_at,
         l.end_at,
         l.kind,
         l.status,
         l.meet,
         l.topic,
         l.pickup,
         coalesce(nullif(btrim(p.full_name), ''), ''),
         coalesce(sc.timezone, 'UTC')
    from public.lessons l
    left join public.profiles p on p.id = l.instructor_id
    left join public.schools sc on sc.id = l.school_id
   where l.student_id = p_student_id
     and l.end_at > now()
     and l.status in ('booked', 'confirmed', 'in_lesson')
     and l.kind is distinct from 'blocked'
   order by l.start_at, l.id
   limit 50;
end;
$$;

revoke all on function public.my_upcoming_lessons(uuid) from public, anon;
grant execute on function public.my_upcoming_lessons(uuid) to authenticated;

select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       p.proconfig as config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'my_upcoming_lessons';

select has_function_privilege('anon', 'public.my_upcoming_lessons(uuid)', 'execute') as anon_exec,
       has_function_privilege('authenticated', 'public.my_upcoming_lessons(uuid)', 'execute') as auth_exec,
       has_function_privilege('public', 'public.my_upcoming_lessons(uuid)', 'execute') as public_exec;

rollback;
