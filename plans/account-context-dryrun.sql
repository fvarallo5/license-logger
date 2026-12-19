-- Dry run: account context (20261219180000_account_context.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.my_account_context() and public.family_pending_drives(uuid, timestamptz, uuid, int).
-- Drops: nothing.
-- Replaces: those two functions if this file is applied twice (create or replace).
-- Grants: execute to authenticated only. Execute is revoked from public and anon.

begin;

-- Account context for sign-in routing (A09).
-- One JSON object tells the app whether the caller is staff, family, a student, or new.
-- pending_signoffs() has no student argument, so family_pending_drives() lists the
-- practice drives this caller may sign for one student, newest first, with keyset paging.

-- account_type is derived from the caller's rows, not from profiles.account_type.
-- A profile can still say "unset" or a stale label after sign-in. Routing uses the rows:
--   staff  — any school_members row (family and student are still returned)
--   family — an active family_links row and no school role
--   student — a students row owned by the caller, and neither of the above
--   new    — none of those
-- A person who is both a student and a parent, with no school role, is "family".
-- The student id is still returned so the app can see both.

create or replace function public.my_account_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_staff jsonb;
  v_family jsonb;
  v_student uuid;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'school_id', m.school_id,
             'school_name', sc.name,
             'role', m.role,
             'access', m.access
           )
           order by sc.name, m.school_id
         ), '[]'::jsonb)
    into v_staff
    from public.school_members m
    join public.schools sc on sc.id = m.school_id
   where m.user_id = uid;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'student_id', s.id,
             'first_name', s.first_name,
             'last_name', s.last_name,
             'school_name', sc.name,
             'can_sign', f.can_sign
           )
           order by s.last_name, s.first_name, s.id
         ), '[]'::jsonb)
    into v_family
    from public.family_links f
    join public.students s on s.id = f.student_id
    left join public.schools sc on sc.id = s.school_id
   where f.user_id = uid
     and f.status = 'active';

  -- One id. If a person owns more than one profile, the enrolled row wins, then the oldest.
  select s.id
    into v_student
    from public.students s
   where s.user_id = uid
   order by (s.school_id is null), s.created_at, s.id
   limit 1;

  return jsonb_build_object(
    'staff', v_staff,
    'family', v_family,
    'student', to_jsonb(v_student),
    'account_type', case
      when jsonb_array_length(v_staff) > 0 then 'staff'
      when jsonb_array_length(v_family) > 0 then 'family'
      when v_student is not null then 'student'
      else 'new'
    end
  );
end;
$$;

-- Pending practice drives the caller may sign for one linked student.
-- Empty when the caller is not an active family member with can_sign for that student.
-- Newest first. Pass the last row's started_at and id for the next page.
create or replace function public.family_pending_drives(
  p_student_id uuid,
  p_before_started_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 50
)
returns table (
  drive_id uuid,
  student_id uuid,
  first_name text,
  started_at timestamptz,
  duration_minutes int,
  night_minutes int,
  distance_miles numeric,
  supervisor_name text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.student_id, s.first_name, d.started_at, d.duration_minutes, d.night_minutes,
         d.distance_miles, sp.name
    from public.drives d
    join public.students s on s.id = d.student_id
    join public.family_links f
      on f.student_id = d.student_id
     and f.user_id = (select auth.uid())
     and f.status = 'active'
     and f.can_sign
    left join public.supervisors sp on sp.id = d.supervisor_id
   where d.student_id = p_student_id
     and d.status = 'pending'
     and d.kind = 'practice'
     and (
       p_before_started_at is null
       or (d.started_at, d.id) < (
         p_before_started_at,
         coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)
       )
     )
   order by d.started_at desc, d.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke all on function public.my_account_context() from public, anon;
revoke all on function public.family_pending_drives(uuid, timestamptz, uuid, int) from public, anon;
grant execute on function public.my_account_context() to authenticated;
grant execute on function public.family_pending_drives(uuid, timestamptz, uuid, int) to authenticated;

-- Catalog: the two functions are security-definer or invoker as written, search_path pinned,
-- and anon cannot execute them.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_account_context', 'family_pending_drives')
 order by p.proname;

select p.proname,
       r.rolname,
       has_function_privilege(r.rolname, p.oid, 'execute') as can_execute
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated')) as r(rolname)
 where n.nspname = 'public'
   and p.proname in ('my_account_context', 'family_pending_drives')
 order by p.proname, r.rolname;

-- Default PUBLIC execute must be gone. An empty acl entry for PUBLIC means it was revoked.
select p.proname,
       coalesce(a.privilege_type, '(no public grant)') as public_privilege
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  left join lateral aclexplode(p.proacl) a on a.grantee = 0
 where n.nspname = 'public'
   and p.proname in ('my_account_context', 'family_pending_drives')
 order by p.proname;

rollback;
