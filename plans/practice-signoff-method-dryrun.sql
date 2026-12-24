-- Dry run: practice sign-off method on phone pull (20261223203000_practice_signoff_method.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Drops: public.my_drives_since(uuid, timestamptz, int, uuid)
-- Creates: the same function with signoff_method on the result row.
-- Does not change sign_drive. Instructor sign-off on a practice drive is already refused.
-- Grants: execute to authenticated. anon and public get nothing.

begin;

-- M04: the phone needs the sign-off method on pull so it can show who signed
-- and how. Practice drives were already refused for method instructor
-- (kind must be lesson). This migration does not change sign_drive.
--
-- Drops and recreates public.my_drives_since because the return row gains
-- signoff_method. Grants stay authenticated only.

drop function if exists public.my_drives_since(uuid, timestamptz, int, uuid);

create function public.my_drives_since(
  p_student_id uuid,
  p_since timestamptz default null,
  p_limit int default 200,
  p_after_id uuid default null
)
returns table (
  id uuid,
  student_id uuid,
  status text,
  kind text,
  source text,
  manual boolean,
  started_at timestamptz,
  ended_at timestamptz,
  tz text,
  local_date date,
  duration_minutes int,
  night_minutes int,
  distance_miles numeric,
  start_label text,
  end_label text,
  notes text,
  skill_labels text[],
  signer_name text,
  signoff_method text,
  reason text,
  locked_at timestamptz,
  updated_at timestamptz
)
language plpgsql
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
  select d.id,
         d.student_id,
         d.status,
         d.kind,
         d.source,
         d.source = 'manual',
         d.started_at,
         d.ended_at,
         d.tz,
         d.local_date,
         d.duration_minutes,
         d.night_minutes,
         round(d.distance_miles, 1),
         d.start_label,
         d.end_label,
         d.notes,
         coalesce((
           select array_agg(c.label order by c.sort, c.label)
             from public.drive_skills ds
             join public.skill_catalog c on c.id = ds.skill_id
            where ds.drive_id = d.id
         ), '{}'::text[]),
         so.supervisor_name,
         so.method,
         case
           when d.status = 'voided' then d.void_reason
           when d.status = 'rejected' then nullif(btrim(d.reject_reason), '')
           else null
         end,
         d.locked_at,
         d.updated_at
    from public.drives d
    left join public.drive_signoffs so on so.drive_id = d.id
   where d.student_id = p_student_id
     and (
       p_since is null
       or (d.updated_at, d.id) > (
         p_since,
         coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)
       )
     )
   order by d.updated_at, d.id
   limit least(greatest(coalesce(p_limit, 200), 1), 200);
end;
$$;

revoke all on function public.my_drives_since(uuid, timestamptz, int, uuid) from public, anon;
grant execute on function public.my_drives_since(uuid, timestamptz, int, uuid) to authenticated;

comment on function public.my_drives_since(uuid, timestamptz, int, uuid) is
  'Drives for one visible student changed after the cursor. Ordered by updated_at, id for keyset paging. Includes signer, sign-off method, and reject or void reason.';

select pg_get_function_result(p.oid) as result
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'my_drives_since';

select has_function_privilege('anon', 'public.my_drives_since(uuid, timestamptz, int, uuid)', 'execute') as anon_exec,
       has_function_privilege('authenticated', 'public.my_drives_since(uuid, timestamptz, int, uuid)', 'execute') as auth_exec,
       has_function_privilege('public', 'public.my_drives_since(uuid, timestamptz, int, uuid)', 'execute') as public_exec;

rollback;
