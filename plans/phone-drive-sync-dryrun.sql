-- Dry run: phone drive sync (20261223180000_phone_drive_sync.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.drives.reject_reason, drives_student_updated_idx,
--   public.save_drive(jsonb), public.my_drives_since(uuid, timestamptz, int, uuid).
-- Replaces: private.drives_before_write, public.reject_drive,
--   public.list_drives, public.pending_signoffs, public.family_pending_drives.
-- Drops: the previous signatures of those three list functions (recreated below).
-- Grants: save_drive and my_drives_since to authenticated only.
--   The list functions keep their previous grants. anon and public get nothing.
--
-- save_drive accepts the phone's drive id. The same payload returns the same row
-- and does not write again. A signed, voided, or rejected drive returns status
-- locked and is left unchanged. Minutes in the payload are ignored.
-- my_drives_since pages by (updated_at, id).

begin;

-- Phone drive sync (M02 / B11).
--
-- The phone picks the drive id before it has a signal. save_drive inserts that
-- id once and, on a retry, returns the same row instead of a second drive.
-- The server decides the credited minutes. The phone's minute numbers are
-- ignored. my_drives_since is the pull-down: everything for one student that
-- changed after the phone's cursor, including a sign-off made on the web.
-- Route points stay on drive_route_chunks (the phone uploads them in pieces).

alter table public.drives
  add column reject_reason text;

alter table public.drives
  add constraint drives_reject_reason_check
  check (reject_reason is null or char_length(reject_reason) <= 500);

comment on column public.drives.reject_reason is
  'Why a family member sent this drive back. Set only by reject_drive. save_drive leaves a rejected drive unchanged.';

-- Same credit rules as B10. App users cannot set reject_reason; reject_drive does.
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
    new.school_id := private.student_school_id(new.student_id);   -- NULL for independent students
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
    -- Unsigned drives follow the student when they join/leave a school (trusted code only).
    if new.school_id is distinct from old.school_id and (client or old.locked_at is not null) then
      raise exception 'Drive owner fields cannot change' using errcode = '42501';
    end if;
    if new.student_id is distinct from old.student_id
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at then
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

-- Pull-down index: student, then the keyset (updated_at, id).
create index drives_student_updated_idx
  on public.drives (student_id, updated_at, id);

-- ---------------------------------------------------------------------------
-- save_drive: one id, one row. A second call with the same payload does not
-- write again. A changed payload updates an unlocked pending drive. A signed,
-- voided, or rejected drive returns {status: locked} and is left as it was.
-- ---------------------------------------------------------------------------
create or replace function public.save_drive(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_id uuid;
  v_student uuid;
  v_started timestamptz;
  v_ended timestamptz;
  v_tz text;
  v_source text;
  v_kind text;
  v_miles numeric(7, 2);
  v_route text;
  v_route_count int;
  v_start_label text;
  v_end_label text;
  v_notes text;
  v_app text;
  v_existing public.drives;
  v_school uuid;
  v_ns time;
  v_ne time;
  v_minutes int := 0;
  v_night int := 0;
  v_status text;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Drive payload must be an object' using errcode = '22023';
  end if;

  begin
    v_id := nullif(btrim(p ->> 'id'), '')::uuid;
    v_student := nullif(btrim(p ->> 'student_id'), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'id and student_id must be uuids' using errcode = '22023';
  end;
  if v_id is null or v_student is null then
    raise exception 'id and student_id are required' using errcode = '22023';
  end if;

  begin
    v_started := nullif(btrim(p ->> 'started_at'), '')::timestamptz;
    if nullif(btrim(p ->> 'ended_at'), '') is null then
      v_ended := null;
    else
      v_ended := btrim(p ->> 'ended_at')::timestamptz;
    end if;
  exception when invalid_text_representation or datetime_field_overflow then
    raise exception 'started_at and ended_at must be timestamps' using errcode = '22023';
  end;
  if v_started is null then
    raise exception 'started_at is required' using errcode = '22023';
  end if;
  if v_ended is not null and v_ended < v_started then
    raise exception 'ended_at is before started_at' using errcode = '22023';
  end if;

  v_tz := btrim(coalesce(p ->> 'tz', ''));
  if v_tz = '' or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = v_tz) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;

  v_source := coalesce(nullif(btrim(p ->> 'source'), ''), 'gps');
  if v_source not in ('gps', 'auto_detected', 'manual') then
    raise exception 'source must be gps, auto_detected, or manual' using errcode = '22023';
  end if;

  v_kind := coalesce(nullif(btrim(p ->> 'kind'), ''), 'practice');
  if v_kind <> 'practice' then
    raise exception 'The phone can only save practice drives' using errcode = '22023';
  end if;

  if not private.can_log_drive(v_student, v_kind) then
    raise exception 'Not allowed to log this drive' using errcode = '42501';
  end if;

  begin
    v_miles := round(coalesce(nullif(btrim(p ->> 'distance_miles'), '')::numeric, 0), 1);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'distance_miles is out of range' using errcode = '22023';
  end;
  if v_miles < 0 or v_miles >= 2000 then
    raise exception 'distance_miles is out of range' using errcode = '22023';
  end if;

  v_route := p ->> 'route_polyline';
  if v_route is not null and char_length(v_route) > 200000 then
    raise exception 'route_polyline is too long' using errcode = '22023';
  end if;
  if v_route = '' then
    v_route := null;
  end if;

  begin
    v_route_count := coalesce(nullif(btrim(p ->> 'route_point_count'), '')::int, 0);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'route_point_count is out of range' using errcode = '22023';
  end;
  if v_route_count < 0 then
    raise exception 'route_point_count is out of range' using errcode = '22023';
  end if;

  v_start_label := left(coalesce(p ->> 'start_label', ''), 120);
  v_end_label := left(coalesce(p ->> 'end_label', ''), 120);
  v_notes := left(coalesce(p ->> 'notes', ''), 2000);
  v_app := left(coalesce(p ->> 'app_version', ''), 80);

  select * into v_existing from public.drives where id = v_id for update;
  if v_existing.id is not null then
    if v_existing.student_id is distinct from v_student or v_existing.kind <> 'practice' then
      raise exception 'Drive belongs to another student' using errcode = '42501';
    end if;
    if v_existing.locked_at is not null
       or v_existing.status in ('signed', 'voided', 'rejected') then
      return jsonb_build_object(
        'status', 'locked',
        'id', v_existing.id,
        'drive_status', v_existing.status,
        'duration_minutes', v_existing.duration_minutes,
        'night_minutes', v_existing.night_minutes,
        'distance_miles', v_existing.distance_miles,
        'local_date', v_existing.local_date,
        'locked_at', v_existing.locked_at,
        'updated_at', v_existing.updated_at
      );
    end if;
  end if;

  -- duration_minutes and night_minutes in p are ignored on purpose.
  if v_ended is null then
    v_minutes := 0;
    v_night := 0;
    v_status := 'in_progress';
  else
    select s.school_id into v_school from public.students s where s.id = v_student;
    select w.night_start, w.night_end into v_ns, v_ne
      from private.school_night_window(v_school) w;
    if v_ns is null then
      v_ns := time '18:00';
      v_ne := time '06:00';
    end if;
    select c.duration_minutes, c.night_minutes into v_minutes, v_night
      from private.drive_clock_credit(v_started, v_ended, v_tz, v_ns, v_ne) c;
    v_status := 'pending';
  end if;

  if v_existing.id is not null
     and v_existing.kind = v_kind
     and v_existing.source = v_source
     and v_existing.status = v_status
     and v_existing.started_at = v_started
     and v_existing.ended_at is not distinct from v_ended
     and v_existing.tz = v_tz
     and v_existing.duration_minutes = v_minutes
     and v_existing.night_minutes = v_night
     and v_existing.distance_miles = v_miles
     and v_existing.start_label = v_start_label
     and v_existing.end_label = v_end_label
     and v_existing.notes = v_notes
     and v_existing.route_polyline is not distinct from v_route
     and v_existing.route_point_count = v_route_count
     and v_existing.app_version = v_app
  then
    return jsonb_build_object(
      'status', 'saved',
      'id', v_existing.id,
      'drive_status', v_existing.status,
      'duration_minutes', v_existing.duration_minutes,
      'night_minutes', v_existing.night_minutes,
      'distance_miles', v_existing.distance_miles,
      'local_date', v_existing.local_date,
      'locked_at', v_existing.locked_at,
      'updated_at', v_existing.updated_at
    );
  end if;

  if v_existing.id is null then
    insert into public.drives (
      id, student_id, kind, source, status,
      started_at, ended_at, tz,
      duration_minutes, night_minutes, distance_miles,
      start_label, end_label, notes,
      route_polyline, route_point_count, app_version, created_by
    ) values (
      v_id, v_student, v_kind, v_source, v_status,
      v_started, v_ended, v_tz,
      v_minutes, v_night, v_miles,
      v_start_label, v_end_label, v_notes,
      v_route, v_route_count, v_app, uid
    );
  else
    update public.drives set
      kind = v_kind,
      source = v_source,
      status = v_status,
      started_at = v_started,
      ended_at = v_ended,
      tz = v_tz,
      duration_minutes = v_minutes,
      night_minutes = v_night,
      distance_miles = v_miles,
      start_label = v_start_label,
      end_label = v_end_label,
      notes = v_notes,
      route_polyline = v_route,
      route_point_count = v_route_count,
      app_version = v_app,
      reject_reason = null
    where id = v_id;
  end if;

  select * into v_existing from public.drives where id = v_id;
  return jsonb_build_object(
    'status', 'saved',
    'id', v_existing.id,
    'drive_status', v_existing.status,
    'duration_minutes', v_existing.duration_minutes,
    'night_minutes', v_existing.night_minutes,
    'distance_miles', v_existing.distance_miles,
    'local_date', v_existing.local_date,
    'locked_at', v_existing.locked_at,
    'updated_at', v_existing.updated_at
  );
end;
$$;

revoke all on function public.save_drive(jsonb) from public, anon;
grant execute on function public.save_drive(jsonb) to authenticated;

comment on function public.save_drive(jsonb) is
  'Insert or update one practice drive by the phone''s id. A repeat of the same payload returns the saved row and does not write. A signed, voided, or rejected drive returns status locked and is left unchanged.';

-- ---------------------------------------------------------------------------
-- Pull drives changed since the phone's cursor. Keyset is (updated_at, id).
-- Pass the last row's updated_at and id for the next page.
-- ---------------------------------------------------------------------------
create or replace function public.my_drives_since(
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
  'Drives for one visible student changed after the cursor. Ordered by updated_at, id for keyset paging. Includes signer and reject or void reason.';

-- Family rejection keeps a structured reason the phone can pull down.
-- The note line stays so the desk and family page still show it in the notes.
create or replace function public.reject_drive(p_drive_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.drives;
  v_reason text := left(btrim(coalesce(p_reason, '')), 500);
begin
  select * into d from public.drives where id = p_drive_id for update;
  if d.id is null or not private.can_act_for_student(d.student_id) then
    raise exception 'Drive not found' using errcode = 'P0002';
  end if;
  if d.status <> 'pending' then
    raise exception 'Only pending drives can be rejected' using errcode = '22023';
  end if;
  update public.drives
     set status = 'rejected',
         reject_reason = nullif(v_reason, ''),
         notes = left(
           trim(both from notes || case when v_reason <> '' then E'\nRejected: ' || v_reason else '' end),
           2000
         )
   where id = d.id;
end;
$$;

revoke all on function public.reject_drive(uuid, text) from public, anon;
grant execute on function public.reject_drive(uuid, text) to authenticated;

-- source was already on list_drives. manual is the label flag for "Entered by hand".
drop function if exists public.list_drives(uuid, timestamptz, uuid, int);
create function public.list_drives(
  p_student_id uuid,
  p_before_started_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 50
)
returns table (
  id uuid, student_id uuid, supervisor_id uuid, supervisor_name text, kind text, source text, status text,
  started_at timestamptz, ended_at timestamptz, tz text, local_date date, duration_minutes int, night_minutes int,
  distance_miles numeric, start_label text, end_label text, conditions text[], skills text[], notes text,
  has_route boolean, locked_at timestamptz, weather_minutes int, skill_labels text[], manual boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.student_id, d.supervisor_id, sp.name, d.kind, d.source, d.status,
         d.started_at, d.ended_at, d.tz, d.local_date, d.duration_minutes, d.night_minutes,
         round(d.distance_miles, 1), d.start_label, d.end_label, d.conditions, d.skills, d.notes,
         d.route_polyline is not null, d.locked_at, d.weather_minutes,
         coalesce((
           select array_agg(c.label order by c.sort, c.label)
             from public.drive_skills ds
             join public.skill_catalog c on c.id = ds.skill_id
            where ds.drive_id = d.id
         ), '{}'::text[]),
         d.source = 'manual'
    from public.drives d
    left join public.supervisors sp on sp.id = d.supervisor_id
   where d.student_id = p_student_id
     and (p_before_started_at is null
          or (d.started_at, d.id) < (p_before_started_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by d.started_at desc, d.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke all on function public.list_drives(uuid, timestamptz, uuid, int) from public, anon;
grant execute on function public.list_drives(uuid, timestamptz, uuid, int) to authenticated, service_role;

drop function if exists public.pending_signoffs(int);
create function public.pending_signoffs(p_limit int default 50)
returns table (
  drive_id uuid, student_id uuid, first_name text, started_at timestamptz,
  duration_minutes int, night_minutes int, distance_miles numeric, supervisor_name text,
  skill_labels text[], source text, manual boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.student_id, s.first_name, d.started_at, d.duration_minutes, d.night_minutes,
         round(d.distance_miles, 1), sp.name,
         coalesce((
           select array_agg(c.label order by c.sort, c.label)
             from public.drive_skills ds
             join public.skill_catalog c on c.id = ds.skill_id
            where ds.drive_id = d.id
         ), '{}'::text[]),
         d.source,
         d.source = 'manual'
    from public.drives d
    join public.students s on s.id = d.student_id
    join public.family_links f on f.student_id = d.student_id
         and f.user_id = (select auth.uid()) and f.status = 'active' and f.can_sign
    left join public.supervisors sp on sp.id = d.supervisor_id
   where d.status = 'pending' and d.kind = 'practice'
   order by d.started_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke all on function public.pending_signoffs(int) from public, anon;
grant execute on function public.pending_signoffs(int) to authenticated;

drop function if exists public.family_pending_drives(uuid, timestamptz, uuid, int);
create function public.family_pending_drives(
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
  supervisor_name text,
  skill_labels text[],
  source text,
  manual boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.student_id, s.first_name, d.started_at, d.duration_minutes, d.night_minutes,
         round(d.distance_miles, 1), sp.name,
         coalesce((
           select array_agg(c.label order by c.sort, c.label)
             from public.drive_skills ds
             join public.skill_catalog c on c.id = ds.skill_id
            where ds.drive_id = d.id
         ), '{}'::text[]),
         d.source,
         d.source = 'manual'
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

revoke all on function public.family_pending_drives(uuid, timestamptz, uuid, int) from public, anon;
grant execute on function public.family_pending_drives(uuid, timestamptz, uuid, int) to authenticated;

select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('save_drive', 'my_drives_since', 'list_drives', 'pending_signoffs', 'family_pending_drives', 'reject_drive')
 order by 1, 2;

select indexname, indexdef
  from pg_indexes
 where schemaname = 'public' and indexname = 'drives_student_updated_idx';

select column_name, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name = 'drives' and column_name = 'reject_reason';

select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('save_drive', 'my_drives_since')
 order by 1;

rollback;
