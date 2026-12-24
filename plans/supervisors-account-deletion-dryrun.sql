-- Dry run: supervisors and account deletion (20261223183346_supervisors_account_deletion.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Replaces: private.drive_skills_guard, private.drives_before_write.
-- Creates: private.can_name_supervisor, private.supervisor_is_school_instructor,
--   public.save_supervisor, public.deactivate_supervisor, public.my_supervisors,
--   private.account_deletions, private.is_sole_school_owner,
--   private.account_deletion_effect, public.request_account_deletion,
--   public.apply_account_deletion, public.finish_account_deletion.
-- Grants: save_supervisor, deactivate_supervisor, my_supervisors, and
--   request_account_deletion to authenticated.
--   apply_account_deletion and finish_account_deletion to service_role only.
--   anon and public get nothing. The private table has no policies.
--
-- A student or a family member who can sign may name a parent, guardian, or
-- other adult. School instructors stay on the desk. Deactivate sets active
-- false and does not delete the row.
-- request_account_deletion records what stays and what goes. It does not
-- delete. apply_account_deletion does the data change. The only school owner
-- is refused. Signed and voided school drives stay, including after the
-- student leaves. An independent profile with no school record is removed,
-- including its drives.

begin;

-- Supervisors from the phone, and account deletion (M03 / B12 / B13).
--
-- save_supervisor, deactivate_supervisor and my_supervisors let the student
-- and a family member who can sign name the adult who will initial a drive.
-- School instructors stay on the desk.
--
-- request_account_deletion records what will be kept and deleted.
-- apply_account_deletion does the data change. The delete-account function
-- then removes the sign-in and marks the request done.
-- A school's signed and voided drives stay, with the student's name.
-- Leaving a school clears students.school_id but keeps those drives and the
-- enrollment row. Deleting the account must not remove them.
-- An independent profile with no school record, including its drives, is removed.

-- A cascade from the drive or the student may remove skills on a signed drive.
-- A direct delete from the app still cannot.
create or replace function private.drive_skills_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  d public.drives;
  v_drive uuid := case when tg_op = 'DELETE' then old.drive_id else new.drive_id end;
begin
  select * into d from public.drives where id = v_drive;
  if d.id is null then
    if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
      return old;
    end if;
    raise exception 'Drive not found' using errcode = 'P0002';
  end if;
  if d.locked_at is not null or d.status = 'signed' then
    if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
      return old;
    end if;
    -- Account deletion nulls added_by while the flag is on. The auth user
    -- is removed later, and ON DELETE SET NULL would update this locked row.
    if tg_op = 'UPDATE'
       and current_setting('ll.account_deletion', true) = 'on'
       and new.added_by is null
       and new.drive_id is not distinct from old.drive_id
       and new.skill_id is not distinct from old.skill_id
       and new.created_at is not distinct from old.created_at
    then
      return new;
    end if;
    raise exception 'This drive is signed and locked' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and current_user in ('authenticated', 'anon') then
    new.added_by := (select auth.uid());
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.drive_skills_guard() from public, anon, authenticated;

-- Account deletion may clear created_by on a drive the school keeps.
-- Every other owner-field change stays refused.
create or replace function private.drives_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  client boolean := current_user in ('authenticated', 'anon');
  v_ns time;
  v_ne time;
begin
  if tg_op = 'INSERT' then
    if not private.student_exists(new.student_id) then
      raise exception 'Student not found' using errcode = 'P0002';
    end if;
    new.school_id := private.student_school_id(new.student_id);
    if client then
      new.created_by := (select auth.uid());
      if new.status in ('signed', 'voided') or new.locked_at is not null then
        raise exception 'Drives are signed with sign_drive()' using errcode = '42501';
      end if;
      new.void_reason := null;
      new.reject_reason := null;
    end if;
  else
    if client then
      new.reject_reason := old.reject_reason;
    end if;
    if new.school_id is distinct from old.school_id and (client or old.locked_at is not null) then
      raise exception 'Drive owner fields cannot change' using errcode = '42501';
    end if;
    if new.student_id is distinct from old.student_id
       or new.created_at is distinct from old.created_at
       or (
         new.created_by is distinct from old.created_by
         and not (
           current_setting('ll.account_deletion', true) = 'on'
           and new.created_by is null
         )
       ) then
      raise exception 'Drive owner fields cannot change' using errcode = '42501';
    end if;

    if old.locked_at is not null then
      if (new.started_at, new.ended_at, new.tz, new.duration_minutes, new.night_minutes,
          new.distance_miles, new.route_polyline, new.route_point_count, new.supervisor_id,
          new.kind, new.source, new.start_label, new.end_label, new.locked_at)
         is distinct from
         (old.started_at, old.ended_at, old.tz, old.duration_minutes, old.night_minutes,
          old.distance_miles, old.route_polyline, old.route_point_count, old.supervisor_id,
          old.kind, old.source, old.start_label, old.end_label, old.locked_at) then
        raise exception 'This drive is signed and locked' using errcode = '42501';
      end if;
      if new.status is distinct from old.status and (client or new.status <> 'voided') then
        raise exception 'This drive is signed and locked' using errcode = '42501';
      end if;
    elsif client and (new.status in ('signed', 'voided') or new.locked_at is not null) then
      raise exception 'Drives are signed with sign_drive()' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;

  if client and new.locked_at is null and new.status is distinct from 'signed' then
    if new.ended_at is null then
      new.duration_minutes := 0;
      new.night_minutes := 0;
    else
      select w.night_start, w.night_end into v_ns, v_ne
        from private.school_night_window(new.school_id) w;
      if v_ns is null then
        v_ns := time '18:00';
        v_ne := time '06:00';
      end if;
      select c.duration_minutes, c.night_minutes
        into new.duration_minutes, new.night_minutes
        from private.drive_clock_credit(new.started_at, new.ended_at, new.tz, v_ns, v_ne) c;
    end if;
    new.distance_miles := round(coalesce(new.distance_miles, 0), 1);
  end if;

  new.local_date := (new.started_at at time zone new.tz)::date;
  if new.status = 'signed' and new.locked_at is null then
    new.locked_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.drives_before_write() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Supervisors the phone can name
-- ---------------------------------------------------------------------------

create or replace function private.can_name_supervisor(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.students s
     where s.id = p_student_id and s.user_id = (select auth.uid())
  ) or exists (
    select 1 from public.family_links f
     where f.student_id = p_student_id
       and f.user_id = (select auth.uid())
       and f.status = 'active'
       and f.can_sign
  );
$$;

revoke all on function private.can_name_supervisor(uuid) from public, anon, authenticated;

create or replace function private.supervisor_is_school_instructor(p_row public.supervisors)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_row.relationship = 'instructor'
      or exists (
        select 1 from public.school_members m
         where m.user_id = p_row.user_id
           and m.role = 'instructor'
           and m.school_id is not distinct from p_row.school_id
      );
$$;

revoke all on function private.supervisor_is_school_instructor(public.supervisors) from public, anon, authenticated;

create or replace function public.save_supervisor(
  p_student_id uuid,
  p_id uuid default null,
  p_name text default null,
  p_relationship text default null,
  p_meets_requirements boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_name text := trim(coalesce(p_name, ''));
  v_rel text := lower(trim(coalesce(p_relationship, '')));
  sp public.supervisors;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not private.can_name_supervisor(p_student_id) then
    raise exception 'Student not found' using errcode = 'P0002';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Name must be 1 to 80 characters' using errcode = '22023';
  end if;
  if v_rel not in ('parent', 'guardian', 'other') then
    raise exception 'Pick a relationship' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.supervisors (student_id, name, relationship, meets_requirements, can_sign, active, created_by)
    values (p_student_id, v_name, v_rel, coalesce(p_meets_requirements, false), true, true, uid)
    returning * into sp;
  else
    select * into sp from public.supervisors where id = p_id and student_id = p_student_id for update;
    if sp.id is null then
      raise exception 'Supervisor not found' using errcode = 'P0002';
    end if;
    if private.supervisor_is_school_instructor(sp) then
      raise exception 'The school manages this supervisor' using errcode = '42501';
    end if;
    update public.supervisors
       set name = v_name,
           relationship = v_rel,
           meets_requirements = coalesce(p_meets_requirements, false)
     where id = sp.id
     returning * into sp;
  end if;

  return jsonb_build_object(
    'id', sp.id,
    'student_id', sp.student_id,
    'name', sp.name,
    'relationship', sp.relationship,
    'meets_requirements', sp.meets_requirements,
    'can_sign', sp.can_sign,
    'active', sp.active
  );
end;
$$;

create or replace function public.deactivate_supervisor(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  sp public.supervisors;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  select * into sp from public.supervisors where id = p_id for update;
  if sp.id is null or not private.can_name_supervisor(sp.student_id) then
    raise exception 'Supervisor not found' using errcode = 'P0002';
  end if;
  if private.supervisor_is_school_instructor(sp) then
    raise exception 'The school manages this supervisor' using errcode = '42501';
  end if;
  update public.supervisors set active = false where id = sp.id returning * into sp;
  return jsonb_build_object(
    'id', sp.id,
    'student_id', sp.student_id,
    'name', sp.name,
    'active', sp.active
  );
end;
$$;

create or replace function public.my_supervisors(p_student_id uuid)
returns table (
  id uuid,
  name text,
  relationship text,
  meets_requirements boolean,
  can_sign boolean,
  signed_count bigint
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
  if not private.can_view_student(p_student_id) then
    raise exception 'Student not found' using errcode = 'P0002';
  end if;
  return query
  select sp.id, sp.name, sp.relationship, sp.meets_requirements, sp.can_sign,
         (select count(*) from public.drive_signoffs g where g.supervisor_id = sp.id)
    from public.supervisors sp
   where sp.student_id = p_student_id
     and sp.active
   order by sp.name, sp.id;
end;
$$;

revoke all on function public.save_supervisor(uuid, uuid, text, text, boolean) from public, anon;
revoke all on function public.deactivate_supervisor(uuid) from public, anon;
revoke all on function public.my_supervisors(uuid) from public, anon;
grant execute on function public.save_supervisor(uuid, uuid, text, text, boolean) to authenticated;
grant execute on function public.deactivate_supervisor(uuid) to authenticated;
grant execute on function public.my_supervisors(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------------------

create table private.account_deletions (
  user_id uuid primary key,
  requested_at timestamptz not null default now(),
  done_at timestamptz,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table private.account_deletions is
  'One row per person who asked to delete an account. The row stays after the sign-in is gone.';

alter table private.account_deletions enable row level security;
alter table private.account_deletions force row level security;
revoke all on table private.account_deletions from public, anon, authenticated;

drop trigger if exists account_deletions_touch on private.account_deletions;
create trigger account_deletions_touch
  before update on private.account_deletions
  for each row execute function private.touch_updated_at();

create or replace function private.is_sole_school_owner(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.school_members mine
     where mine.user_id = p_user_id
       and mine.role = 'owner'
       and not exists (
         select 1
           from public.school_members other
          where other.school_id = mine.school_id
            and other.role = 'owner'
            and other.user_id <> p_user_id
       )
  );
$$;

revoke all on function private.is_sole_school_owner(uuid) from public, anon, authenticated;

-- Describes the deletion. When p_apply is true, it also makes the change.
-- The auth user is removed by the delete-account function, not here.
create or replace function private.account_deletion_effect(p_user_id uuid, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  learner public.students;
  v_kept jsonb := '[]'::jsonb;
  v_deleted jsonb := '[]'::jsonb;
  v_drop int;
  v_keep int;
  v_label text;
  v_school_record boolean;
begin
  if p_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if private.is_sole_school_owner(p_user_id) then
    return jsonb_build_object(
      'status', 'refused',
      'reason', 'Transfer or remove your school role on the desk first',
      'kept', '[]'::jsonb,
      'deleted', '[]'::jsonb
    );
  end if;

  if p_apply and exists (
    select 1 from private.account_deletions d
     where d.user_id = p_user_id and d.summary ->> 'applied' = 'true'
  ) then
    -- A retry still has to clear these. The stored summary is returned
    -- either way, and the auth delete runs in a later transaction.
    perform set_config('ll.account_deletion', 'on', true);
    update public.drives
       set created_by = null
     where created_by = p_user_id;
    update public.drive_skills
       set added_by = null
     where added_by = p_user_id;
    return (select d.summary from private.account_deletions d where d.user_id = p_user_id);
  end if;

  for learner in
    select * from public.students where user_id = p_user_id order by created_at, id
  loop
    v_label := trim(both from learner.first_name || ' ' || learner.last_name);
    -- school_id is null after leave_school. The enrollment and any signed or
    -- voided drive still stamped with the school are the school's record.
    v_school_record := learner.school_id is not null
      or exists (
        select 1 from public.school_enrollments e
         where e.student_id = learner.id
      )
      or exists (
        select 1 from public.drives d
         where d.student_id = learner.id
           and d.status in ('signed', 'voided')
           and d.school_id is not null
      );
    if v_school_record then
      select count(*) into v_keep
        from public.drives d
       where d.student_id = learner.id
         and d.status in ('signed', 'voided')
         and d.school_id is not null;
      select count(*) into v_drop
        from public.drives d
       where d.student_id = learner.id
         and not (d.status in ('signed', 'voided') and d.school_id is not null);
      v_kept := v_kept || jsonb_build_array(
        format('The school keeps %s on its roster.', v_label)
      );
      if v_keep > 0 then
        v_kept := v_kept || jsonb_build_array(
          format('Signed drives for %s stay on the school record.', v_label)
        );
      end if;
      if v_drop > 0 then
        v_deleted := v_deleted || jsonb_build_array(
          format('Unsigned drives for %s.', v_label)
        );
      end if;
      v_deleted := v_deleted || jsonb_build_array(
        format('The link between this account and %s.', v_label)
      );
    else
      v_deleted := v_deleted || jsonb_build_array(
        format('The independent profile for %s, including drives.', v_label)
      );
    end if;
  end loop;

  if exists (select 1 from public.family_links f where f.user_id = p_user_id) then
    v_deleted := v_deleted || jsonb_build_array('Family links from this account.');
  end if;
  if exists (
    select 1 from public.supervisors sp
     where sp.user_id = p_user_id
       and not exists (select 1 from public.drive_signoffs g where g.supervisor_id = sp.id)
  ) then
    v_deleted := v_deleted || jsonb_build_array('Supervisors with no signed drives.');
  end if;
  if exists (
    select 1
      from public.drive_signoffs g
      join public.drives d on d.id = g.drive_id
      join public.students stu on stu.id = d.student_id
     where g.signer_user_id = p_user_id
       and (
         stu.user_id is distinct from p_user_id
         or (
           stu.school_id is not null
           and d.status in ('signed', 'voided')
           and d.school_id is not null
         )
       )
  ) then
    v_kept := v_kept || jsonb_build_array('Signatures already made keep the signer name.');
  end if;
  if exists (select 1 from public.device_push_tokens t where t.user_id = p_user_id) then
    v_deleted := v_deleted || jsonb_build_array('Push tokens on this account.');
  end if;
  if exists (select 1 from public.school_members m where m.user_id = p_user_id) then
    v_deleted := v_deleted || jsonb_build_array('School access on this account.');
  end if;
  v_deleted := v_deleted || jsonb_build_array('The sign-in.');

  if p_apply then
    perform set_config('ll.account_deletion', 'on', true);

    for learner in
      select * from public.students where user_id = p_user_id order by created_at, id
    loop
      v_school_record := learner.school_id is not null
        or exists (
          select 1 from public.school_enrollments e
           where e.student_id = learner.id
        )
        or exists (
          select 1 from public.drives d
           where d.student_id = learner.id
             and d.status in ('signed', 'voided')
             and d.school_id is not null
        );
      if v_school_record then
        delete from public.drives d
         where d.student_id = learner.id
           and not (d.status in ('signed', 'voided') and d.school_id is not null);
        delete from public.supervisors sp
         where sp.student_id = learner.id
           and not exists (
             select 1 from public.drive_signoffs g where g.supervisor_id = sp.id
           );
        delete from public.family_links f where f.student_id = learner.id;
        update public.students
           set user_id = null
         where id = learner.id;
      else
        delete from public.students where id = learner.id;
      end if;
    end loop;

    delete from public.supervisors sp
     where sp.user_id = p_user_id
       and not exists (select 1 from public.drive_signoffs g where g.supervisor_id = sp.id);
    update public.supervisors
       set user_id = null
     where user_id = p_user_id;
    delete from public.family_links where user_id = p_user_id;
    delete from public.device_push_tokens where user_id = p_user_id;
    delete from public.school_members where user_id = p_user_id;
    delete from public.profiles where id = p_user_id;
    -- Every row this user still owns, including a drive logged for someone
    -- else. ON DELETE SET NULL runs later, with the flag off.
    update public.drives
       set created_by = null
     where created_by = p_user_id;
    update public.drive_skills
       set added_by = null
     where added_by = p_user_id;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'kept', v_kept,
    'deleted', v_deleted
  );
end;
$$;

revoke all on function private.account_deletion_effect(uuid, boolean) from public, anon, authenticated;

create or replace function public.request_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v jsonb;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.account_deletions d
     where d.user_id = uid and d.summary ->> 'applied' = 'true'
  ) then
    return (select d.summary from private.account_deletions d where d.user_id = uid);
  end if;
  v := private.account_deletion_effect(uid, false);
  insert into private.account_deletions (user_id, summary)
  values (uid, v)
  on conflict (user_id) do update
    set summary = excluded.summary,
        requested_at = now(),
        done_at = null;
  return v;
end;
$$;

create or replace function public.apply_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  v := private.account_deletion_effect(p_user_id, true);
  if v ->> 'status' = 'refused' then
    raise exception 'Transfer or remove your school role on the desk first' using errcode = '42501';
  end if;
  if v ->> 'applied' is distinct from 'true' then
    v := v || jsonb_build_object('applied', true);
  end if;
  insert into private.account_deletions (user_id, summary)
  values (p_user_id, v)
  on conflict (user_id) do update
    set summary = excluded.summary,
        requested_at = coalesce(private.account_deletions.requested_at, now());
  return v;
end;
$$;

create or replace function public.finish_account_deletion(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  insert into private.account_deletions (user_id, done_at, summary)
  values (p_user_id, now(), jsonb_build_object('status', 'ok', 'applied', true))
  on conflict (user_id) do update
    set done_at = now();
end;
$$;

revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.apply_account_deletion(uuid) from public, anon, authenticated;
revoke all on function public.finish_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.apply_account_deletion(uuid) to service_role;
grant execute on function public.finish_account_deletion(uuid) to service_role;

select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'public' and p.proname in (
          'save_supervisor', 'deactivate_supervisor', 'my_supervisors',
          'request_account_deletion', 'apply_account_deletion', 'finish_account_deletion'
        ))
    or (n.nspname = 'private' and p.proname in (
          'can_name_supervisor', 'supervisor_is_school_instructor',
          'is_sole_school_owner', 'account_deletion_effect',
          'drive_skills_guard', 'drives_before_write'
        ))
 order by 1, 2, 3;

select column_name, data_type
  from information_schema.columns
 where table_schema = 'private' and table_name = 'account_deletions'
 order by ordinal_position;

select c.relrowsecurity as rls, c.relforcerowsecurity as forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'private' and c.relname = 'account_deletions';

select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       has_function_privilege('service_role', p.oid, 'execute') as service_exec
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in (
     'save_supervisor', 'deactivate_supervisor', 'my_supervisors',
     'request_account_deletion', 'apply_account_deletion', 'finish_account_deletion'
   )
 order by 1;

rollback;
