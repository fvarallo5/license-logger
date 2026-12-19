-- Dry run: schedule parity (20261219150000_schedule_parity.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates (only when missing): private.can_schedule_desk, can_schedule_row,
-- schedule_conflict, lesson_hours, draw_package; updated_at on reservations and
-- slot_templates; the two touch triggers.
-- Replaces: the nine exported public schedule functions, with live's text.
--   Then revoke execute from public and anon, grant execute to authenticated.
-- Drops and recreates, with live's own text: lessons_select, reservations_select,
-- slot_templates_select.
-- Also: FORCE ROW LEVEL SECURITY on the three tables; revoke truncate, trigger and
-- references from anon and authenticated; grant select/insert/update/delete to
-- authenticated and all to service_role; create index if not exists on uncovered
-- schedule foreign keys; recreate the four device_push_tokens policies with
-- ( SELECT auth.uid() AS uid); replace students_after_school_change only
-- if its body still says starts_at.
--
-- Statement shapes: create or replace (exported functions, and the leave trigger
-- only when it still says starts_at), add column if not exists, create-if-missing
-- for the helpers and triggers, policy drop-if-exists plus live's create policy.
-- The prompt also requires revoke/grant and FORCE ROW LEVEL SECURITY. Those are
-- idempotent. FORCE and the truncate revoke are changes from live; see
-- docs/LIVE_MIGRATION_MAP.md.

begin;

-- Schedule parity with live (plans/live-export-2026-12/schedule.csv, Dec 2026).
-- The nine public functions and three policies are copied from that export.
-- On a database that already has them, create-or-replace and policy drop-and-create
-- replay live's own text.
--
-- Changes from live, on purpose:
-- * lessons, reservations and slot_templates get FORCE ROW LEVEL SECURITY.
--   Live has RLS on and not forced (audit A02).
-- * reservations and slot_templates gain updated_at plus private.touch_updated_at().
--   Live has no updated_at on those two tables. lessons already has updated_at on live,
--   and this file does not add a lessons trigger (the export has no trigger list).
-- * TRUNCATE, TRIGGER and REFERENCES are revoked from anon and authenticated on the
--   three tables. Live grants them. supabase/tests/database/06_schema_lint.test.sql
--   forbids them because TRUNCATE bypasses RLS.
-- * private.can_schedule_desk, can_schedule_row, schedule_conflict, lesson_hours and
--   draw_package are created only when missing. They are not in the export and not in
--   older migrations. A push must not replace the live copies.
-- * private.students_after_school_change is replaced only when its body still says
--   starts_at. The lessons column is start_at. Leaving a school would otherwise error.

-- Helpers the exported functions and policies call. Skipped when already present,
-- so this is a no-op on live.
do $helpers$
begin
  if to_regprocedure('private.can_schedule_desk(uuid)') is null then
    execute $fn$
      create function private.can_schedule_desk(p_school_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $body$
        select exists (
          select 1
          from public.school_members
          where school_id = p_school_id
            and user_id = (select auth.uid())
            and role in ('owner', 'admin', 'front_desk')
            and (
              role in ('owner', 'admin')
              or coalesce((access ->> 'board')::boolean, true)
            )
        );
      $body$
    $fn$;
  end if;

  if to_regprocedure('private.can_schedule_row(uuid,uuid)') is null then
    execute $fn$
      create function private.can_schedule_row(p_school_id uuid, p_instructor_id uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $body$
        select private.can_schedule_desk(p_school_id)
          or exists (
            select 1
            from public.school_members
            where school_id = p_school_id
              and user_id = (select auth.uid())
              and user_id = p_instructor_id
          );
      $body$
    $fn$;
  end if;

  if to_regprocedure('private.lesson_hours(timestamp with time zone,timestamp with time zone)') is null then
    execute $fn$
      create function private.lesson_hours(p_start timestamp with time zone, p_end timestamp with time zone)
      returns numeric
      language sql
      immutable
      set search_path = ''
      as $body$
        select round((extract(epoch from (p_end - p_start)) / 3600.0)::numeric, 1);
      $body$
    $fn$;
  end if;

  if to_regprocedure('private.schedule_conflict(uuid,uuid,uuid,timestamp with time zone,timestamp with time zone,integer,integer,uuid,uuid)') is null then
    execute $fn$
      create function private.schedule_conflict(
        p_school_id uuid,
        p_instructor_id uuid,
        p_car_id uuid,
        p_start timestamp with time zone,
        p_end timestamp with time zone,
        p_travel_before integer,
        p_travel_after integer,
        p_exclude_lesson uuid default null,
        p_exclude_reservation uuid default null
      )
      returns text
      language plpgsql
      stable
      security definer
      set search_path = ''
      as $body$
      declare
        v_start timestamp with time zone := p_start - make_interval(mins => coalesce(p_travel_before, 0));
        v_end timestamp with time zone := p_end + make_interval(mins => coalesce(p_travel_after, 0));
      begin
        if exists (
          select 1
          from public.lessons l
          where l.school_id = p_school_id
            and l.instructor_id = p_instructor_id
            and l.status not in ('cancelled', 'no_show')
            and l.id is distinct from p_exclude_lesson
            and (l.start_at - make_interval(mins => l.travel_before_minutes)) < v_end
            and (l.end_at + make_interval(mins => l.travel_after_minutes)) > v_start
        ) or exists (
          select 1
          from public.reservations r
          where r.school_id = p_school_id
            and r.instructor_id = p_instructor_id
            and r.status = 'requested'
            and r.id is distinct from p_exclude_reservation
            and (r.start_at - make_interval(mins => r.travel_before_minutes)) < v_end
            and (r.end_at + make_interval(mins => r.travel_after_minutes)) > v_start
        ) then
          return 'That instructor is already booked at that time';
        end if;

        if p_car_id is not null and (
          exists (
            select 1
            from public.lessons l
            where l.school_id = p_school_id
              and l.car_id = p_car_id
              and l.status not in ('cancelled', 'no_show')
              and l.id is distinct from p_exclude_lesson
              and (l.start_at - make_interval(mins => l.travel_before_minutes)) < v_end
              and (l.end_at + make_interval(mins => l.travel_after_minutes)) > v_start
          ) or exists (
            select 1
            from public.reservations r
            where r.school_id = p_school_id
              and r.car_id = p_car_id
              and r.status = 'requested'
              and r.id is distinct from p_exclude_reservation
              and (r.start_at - make_interval(mins => r.travel_before_minutes)) < v_end
              and (r.end_at + make_interval(mins => r.travel_after_minutes)) > v_start
          )
        ) then
          return 'That car is already booked at that time';
        end if;

        return null;
      end;
      $body$
    $fn$;
  end if;

  if to_regprocedure('private.draw_package(uuid,numeric)') is null then
    execute $fn$
      create function private.draw_package(p_student_id uuid, p_hours numeric)
      returns void
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        pkg public.student_packages%rowtype;
      begin
        if p_student_id is null or p_hours is null or p_hours <= 0 then
          return;
        end if;

        select * into pkg
        from public.student_packages
        where student_id = p_student_id
          and status = 'active'
        order by created_at
        limit 1
        for update;

        if pkg.id is null then
          return;
        end if;

        if pkg.hours_left <= p_hours then
          update public.student_packages
          set hours_left = 0,
              status = 'exhausted'
          where id = pkg.id;
        else
          update public.student_packages
          set hours_left = pkg.hours_left - p_hours
          where id = pkg.id;
        end if;
      end;
      $body$
    $fn$;
  end if;
end
$helpers$;

-- Grant only signatures that exist, so a different live overload is left alone.
do $helper_grants$
declare
  sig text;
begin
  foreach sig in array array[
    'private.can_schedule_desk(uuid)',
    'private.can_schedule_row(uuid,uuid)',
    'private.lesson_hours(timestamp with time zone,timestamp with time zone)',
    'private.schedule_conflict(uuid,uuid,uuid,timestamp with time zone,timestamp with time zone,integer,integer,uuid,uuid)',
    'private.draw_package(uuid,numeric)'
  ]
  loop
    if to_regprocedure(sig) is not null then
      execute format('revoke all on function %s from public, anon', sig);
    end if;
  end loop;
  if to_regprocedure('private.can_schedule_desk(uuid)') is not null then
    execute 'grant execute on function private.can_schedule_desk(uuid) to authenticated';
  end if;
  if to_regprocedure('private.can_schedule_row(uuid,uuid)') is not null then
    execute 'grant execute on function private.can_schedule_row(uuid,uuid) to authenticated';
  end if;
end
$helper_grants$;
CREATE OR REPLACE FUNCTION public.accept_reservation(p_reservation_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rec public.reservations%rowtype;
  lid uuid;
  conflict text;
  draw_when text;
  hrs numeric;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  select * into rec
  from public.reservations
  where id = p_reservation_id
  for update;

  if rec.id is null then
    raise exception 'Request not found';
  end if;
  if rec.status <> 'requested' then
    raise exception 'Request is no longer open';
  end if;
  if not private.can_schedule_row(rec.school_id, rec.instructor_id) then
    raise exception 'Not allowed to accept this request';
  end if;

  conflict := private.schedule_conflict(
    rec.school_id, rec.instructor_id, rec.car_id,
    rec.start_at, rec.end_at, rec.travel_before_minutes, rec.travel_after_minutes,
    null, rec.id
  );
  if conflict is not null then
    raise exception '%', conflict;
  end if;

  select package_draw into draw_when from public.schools where id = rec.school_id;
  hrs := private.lesson_hours(rec.start_at, rec.end_at);

  insert into public.lessons (
    school_id, student_id, instructor_id, car_id, template_id,
    start_at, end_at, travel_before_minutes, travel_after_minutes,
    meet, kind, status, notes, hours_drawn
  ) values (
    rec.school_id, rec.student_id, rec.instructor_id, rec.car_id, rec.template_id,
    rec.start_at, rec.end_at, rec.travel_before_minutes, rec.travel_after_minutes,
    rec.meet, rec.kind, 'booked', rec.note,
    case when coalesce(draw_when, 'accept') = 'accept' then hrs else 0 end
  )
  returning id into lid;

  update public.reservations
  set status = 'accepted', lesson_id = lid
  where id = rec.id;

  if coalesce(draw_when, 'accept') = 'accept' then
    perform private.draw_package(rec.student_id, hrs);
  end if;

  return lid;
end;
$function$;
revoke all on function public.accept_reservation(uuid) from public, anon;
grant execute on function public.accept_reservation(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.add_block(p_school_id uuid, p_instructor_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_name text DEFAULT 'Blocked'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  lid uuid;
  conflict text;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  if not private.can_schedule_row(p_school_id, p_instructor_id) then
    raise exception 'Not allowed to block time';
  end if;
  if p_end <= p_start then
    raise exception 'End must be after start';
  end if;
  if not exists (
    select 1 from public.school_members
    where school_id = p_school_id and user_id = p_instructor_id
  ) then
    raise exception 'Instructor is not on this school';
  end if;

  conflict := private.schedule_conflict(
    p_school_id, p_instructor_id, null, p_start, p_end, 0, 0
  );
  if conflict is not null then
    raise exception '%', conflict;
  end if;

  insert into public.lessons (
    school_id, instructor_id, start_at, end_at, kind, status, name,
    travel_before_minutes, travel_after_minutes
  ) values (
    p_school_id, p_instructor_id, p_start, p_end, 'blocked', 'booked',
    coalesce(nullif(trim(p_name), ''), 'Blocked'),
    0, 0
  )
  returning id into lid;
  return lid;
end;
$function$;
revoke all on function public.add_block(uuid, uuid, timestamp with time zone, timestamp with time zone, text) from public, anon;
grant execute on function public.add_block(uuid, uuid, timestamp with time zone, timestamp with time zone, text) to authenticated;
CREATE OR REPLACE FUNCTION public.add_slot_template(p_school_id uuid, p_instructor_id uuid, p_name text, p_kind text DEFAULT 'btw'::text, p_duration_minutes integer DEFAULT 60, p_travel_before_minutes integer DEFAULT 0, p_travel_after_minutes integer DEFAULT 15, p_days smallint[] DEFAULT '{1,2,3,4,5}'::smallint[], p_window_start text DEFAULT '09:00'::text, p_window_end text DEFAULT '17:00'::text, p_meet text DEFAULT 'lot'::text, p_car_id uuid DEFAULT NULL::uuid, p_min_notice_hours integer DEFAULT 24, p_max_advance_days integer DEFAULT 14, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tid uuid;
  k text := lower(trim(coalesce(p_kind, 'btw')));
  m text := lower(trim(coalesce(p_meet, 'lot')));
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  if not private.can_schedule_row(p_school_id, p_instructor_id) then
    raise exception 'Not allowed to add slots';
  end if;
  if not exists (
    select 1 from public.school_members
    where school_id = p_school_id and user_id = p_instructor_id
  ) then
    raise exception 'Instructor is not on this school';
  end if;
  if k = 'behind-the-wheel' then k := 'btw'; end if;
  if k = 'road-test ride' then k := 'road_test'; end if;
  if k not in ('btw', 'observation', 'classroom', 'road_test', 'blocked') then
    raise exception 'Unknown slot kind';
  end if;
  if m not in ('lot', 'pickup') then
    raise exception 'Meet must be lot or pickup';
  end if;
  if p_car_id is not null and not exists (
    select 1 from public.cars where id = p_car_id and school_id = p_school_id
  ) then
    raise exception 'Car is not on this school';
  end if;

  insert into public.slot_templates (
    school_id, instructor_id, car_id, name, kind, duration_minutes,
    travel_before_minutes, travel_after_minutes, days, window_start, window_end,
    meet, min_notice_hours, max_advance_days, note
  ) values (
    p_school_id,
    p_instructor_id,
    p_car_id,
    trim(p_name),
    k,
    p_duration_minutes,
    coalesce(p_travel_before_minutes, 0),
    coalesce(p_travel_after_minutes, 15),
    p_days,
    p_window_start::time,
    p_window_end::time,
    m,
    coalesce(p_min_notice_hours, 24),
    coalesce(p_max_advance_days, 14),
    coalesce(p_note, '')
  )
  returning id into tid;
  return tid;
end;
$function$;
revoke all on function public.add_slot_template(uuid, uuid, text, text, integer, integer, integer, smallint[], text, text, text, uuid, integer, integer, text) from public, anon;
grant execute on function public.add_slot_template(uuid, uuid, text, text, integer, integer, integer, smallint[], text, text, text, uuid, integer, integer, text) to authenticated;
CREATE OR REPLACE FUNCTION public.book_lesson(p_school_id uuid, p_student_id uuid, p_instructor_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_meet text DEFAULT 'lot'::text, p_kind text DEFAULT 'btw'::text, p_car_id uuid DEFAULT NULL::uuid, p_travel_before_minutes integer DEFAULT 0, p_travel_after_minutes integer DEFAULT 15, p_notes text DEFAULT ''::text, p_template_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  lid uuid;
  k text := lower(trim(coalesce(p_kind, 'btw')));
  m text := lower(trim(coalesce(p_meet, 'lot')));
  conflict text;
  draw_when text;
  hrs numeric;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  if not private.can_schedule_row(p_school_id, p_instructor_id) then
    raise exception 'Not allowed to book lessons';
  end if;
  if p_end <= p_start then
    raise exception 'End must be after start';
  end if;
  if k = 'behind-the-wheel' then k := 'btw'; end if;
  if k = 'road-test ride' then k := 'road_test'; end if;
  if k not in ('btw', 'observation', 'classroom', 'road_test') then
    raise exception 'Unknown lesson kind';
  end if;
  if m not in ('lot', 'pickup') then
    raise exception 'Meet must be lot or pickup';
  end if;
  if not exists (
    select 1 from public.students
    where id = p_student_id and school_id = p_school_id
  ) then
    raise exception 'Student is not on this school';
  end if;
  if not exists (
    select 1 from public.school_members
    where school_id = p_school_id and user_id = p_instructor_id
  ) then
    raise exception 'Instructor is not on this school';
  end if;

  conflict := private.schedule_conflict(
    p_school_id, p_instructor_id, p_car_id,
    p_start, p_end, coalesce(p_travel_before_minutes, 0), coalesce(p_travel_after_minutes, 15)
  );
  if conflict is not null then
    raise exception '%', conflict;
  end if;

  select package_draw into draw_when from public.schools where id = p_school_id;
  hrs := private.lesson_hours(p_start, p_end);

  insert into public.lessons (
    school_id, student_id, instructor_id, car_id, template_id,
    start_at, end_at, travel_before_minutes, travel_after_minutes,
    meet, kind, status, notes, hours_drawn
  ) values (
    p_school_id, p_student_id, p_instructor_id, p_car_id, p_template_id,
    p_start, p_end,
    coalesce(p_travel_before_minutes, 0),
    coalesce(p_travel_after_minutes, 15),
    m, k, 'booked', coalesce(p_notes, ''),
    case when coalesce(draw_when, 'accept') = 'accept' then hrs else 0 end
  )
  returning id into lid;

  if coalesce(draw_when, 'accept') = 'accept' then
    perform private.draw_package(p_student_id, hrs);
  end if;

  return lid;
end;
$function$;
revoke all on function public.book_lesson(uuid, uuid, uuid, timestamp with time zone, timestamp with time zone, text, text, uuid, integer, integer, text, uuid) from public, anon;
grant execute on function public.book_lesson(uuid, uuid, uuid, timestamp with time zone, timestamp with time zone, text, text, uuid, integer, integer, text, uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.decline_reservation(p_reservation_id uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rec public.reservations%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  select * into rec
  from public.reservations
  where id = p_reservation_id
  for update;

  if rec.id is null then
    raise exception 'Request not found';
  end if;
  if rec.status <> 'requested' then
    raise exception 'Request is no longer open';
  end if;
  if not private.can_schedule_row(rec.school_id, rec.instructor_id) then
    raise exception 'Not allowed to decline this request';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 1 then
    raise exception 'Decline reason is required';
  end if;

  update public.reservations
  set status = 'declined', decline_reason = trim(p_reason)
  where id = rec.id;
end;
$function$;
revoke all on function public.decline_reservation(uuid, text) from public, anon;
grant execute on function public.decline_reservation(uuid, text) to authenticated;
CREATE OR REPLACE FUNCTION public.mark_lesson(p_lesson_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rec public.lessons%rowtype;
  st text := lower(trim(p_status));
  draw_when text;
  hrs numeric;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;

  select * into rec
  from public.lessons
  where id = p_lesson_id
  for update;

  if rec.id is null then
    raise exception 'Lesson not found';
  end if;
  if rec.kind = 'blocked' then
    raise exception 'Blocked time cannot be marked taught';
  end if;
  if not private.can_schedule_row(rec.school_id, rec.instructor_id) then
    raise exception 'Not allowed to update this lesson';
  end if;
  if st not in ('taught', 'no_show', 'cancelled', 'in_lesson', 'booked') then
    raise exception 'Unknown lesson status';
  end if;

  select package_draw into draw_when from public.schools where id = rec.school_id;
  hrs := private.lesson_hours(rec.start_at, rec.end_at);

  update public.lessons
  set status = st
  where id = rec.id;

  if st = 'taught'
    and coalesce(draw_when, 'accept') = 'taught'
    and rec.hours_drawn = 0
  then
    perform private.draw_package(rec.student_id, hrs);
    update public.lessons set hours_drawn = hrs where id = rec.id;
  end if;
end;
$function$;
revoke all on function public.mark_lesson(uuid, text) from public, anon;
grant execute on function public.mark_lesson(uuid, text) to authenticated;
CREATE OR REPLACE FUNCTION public.reassign_lesson(p_lesson_id uuid, p_instructor_id uuid, p_car_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rec public.lessons%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  select * into rec from public.lessons where id = p_lesson_id for update;
  if rec.id is null then
    raise exception 'Lesson not found' using errcode = 'P0002';
  end if;
  if rec.kind = 'blocked' then
    raise exception 'Blocked time cannot be reassigned';
  end if;
  if rec.status not in ('booked', 'in_lesson') then
    raise exception 'Only open lessons can be reassigned';
  end if;
  if not private.can_schedule_row(rec.school_id, rec.instructor_id) then
    raise exception 'Not allowed to reassign this lesson' using errcode = '42501';
  end if;
  if not exists (select 1 from public.school_members where school_id = rec.school_id and user_id = p_instructor_id) then
    raise exception 'Instructor is not on this school';
  end if;
  if p_car_id is not null and not exists (select 1 from public.cars where id = p_car_id and school_id = rec.school_id and active) then
    raise exception 'Car is not on this school';
  end if;
  update public.lessons
  set instructor_id = p_instructor_id,
      car_id = coalesce(p_car_id, rec.car_id),
      updated_at = now()
  where id = rec.id;
end;
$function$;
revoke all on function public.reassign_lesson(uuid, uuid, uuid) from public, anon;
grant execute on function public.reassign_lesson(uuid, uuid, uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.request_slot(p_school_id uuid, p_student_id uuid, p_instructor_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_meet text DEFAULT 'lot'::text, p_kind text DEFAULT 'btw'::text, p_car_id uuid DEFAULT NULL::uuid, p_travel_before_minutes integer DEFAULT 0, p_travel_after_minutes integer DEFAULT 15, p_note text DEFAULT ''::text, p_template_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  rid uuid;
  k text := lower(trim(coalesce(p_kind, 'btw')));
  m text := lower(trim(coalesce(p_meet, 'lot')));
  conflict text;
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated';
  end if;
  if not (
    private.can_schedule_row(p_school_id, p_instructor_id)
    or private.can_manage_students(p_school_id)
    or private.can_act_for_student(p_student_id)
  ) then
    raise exception 'Not allowed to request a slot';
  end if;
  if k = 'behind-the-wheel' then k := 'btw'; end if;
  if k = 'road-test ride' then k := 'road_test'; end if;
  if k not in ('btw', 'observation', 'classroom', 'road_test') then
    raise exception 'Unknown lesson kind';
  end if;
  if m not in ('lot', 'pickup') then
    raise exception 'Meet must be lot or pickup';
  end if;
  if not exists (
    select 1 from public.students
    where id = p_student_id and school_id = p_school_id
  ) then
    raise exception 'Student is not on this school';
  end if;

  conflict := private.schedule_conflict(
    p_school_id, p_instructor_id, p_car_id,
    p_start, p_end, coalesce(p_travel_before_minutes, 0), coalesce(p_travel_after_minutes, 15)
  );
  if conflict is not null then
    raise exception '%', conflict;
  end if;

  insert into public.reservations (
    school_id, student_id, instructor_id, car_id, template_id,
    start_at, end_at, travel_before_minutes, travel_after_minutes,
    meet, kind, status, note
  ) values (
    p_school_id, p_student_id, p_instructor_id, p_car_id, p_template_id,
    p_start, p_end,
    coalesce(p_travel_before_minutes, 0),
    coalesce(p_travel_after_minutes, 15),
    m, k, 'requested', coalesce(p_note, '')
  )
  returning id into rid;
  return rid;
end;
$function$;
revoke all on function public.request_slot(uuid, uuid, uuid, timestamp with time zone, timestamp with time zone, text, text, uuid, integer, integer, text, uuid) from public, anon;
grant execute on function public.request_slot(uuid, uuid, uuid, timestamp with time zone, timestamp with time zone, text, text, uuid, integer, integer, text, uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.school_schedule(p_school_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS SETOF lessons
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select * from public.lessons
   where school_id = p_school_id and start_at < p_to and end_at > p_from
   order by start_at
   limit 1000;
$function$;
revoke all on function public.school_schedule(uuid, timestamp with time zone, timestamp with time zone) from public, anon;
grant execute on function public.school_schedule(uuid, timestamp with time zone, timestamp with time zone) to authenticated;

-- Live column list compared with 20261020220000_scheduling.sql: no missing column.
-- updated_at is new on the two tables that do not have it on live.
alter table public.reservations
  add column if not exists updated_at timestamptz not null default now();
alter table public.slot_templates
  add column if not exists updated_at timestamptz not null default now();

do $touch$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'reservations_touch_updated_at'
      and tgrelid = 'public.reservations'::regclass
      and not tgisinternal
  ) then
    execute $t$
      create trigger reservations_touch_updated_at
      before update on public.reservations
      for each row execute function private.touch_updated_at()
    $t$;
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'slot_templates_touch_updated_at'
      and tgrelid = 'public.slot_templates'::regclass
      and not tgisinternal
  ) then
    execute $t$
      create trigger slot_templates_touch_updated_at
      before update on public.slot_templates
      for each row execute function private.touch_updated_at()
    $t$;
  end if;
end
$touch$;
drop policy if exists lessons_select on public.lessons;
create policy lessons_select on public.lessons as permissive for select to authenticated using (((school_id IN ( SELECT private.user_school_ids() AS user_school_ids)) AND (private.can_schedule_desk(school_id) OR (instructor_id = ( SELECT auth.uid() AS uid)))));
drop policy if exists reservations_select on public.reservations;
create policy reservations_select on public.reservations as permissive for select to authenticated using (((school_id IN ( SELECT private.user_school_ids() AS user_school_ids)) AND (private.can_schedule_desk(school_id) OR (instructor_id = ( SELECT auth.uid() AS uid)))));
drop policy if exists slot_templates_select on public.slot_templates;
create policy slot_templates_select on public.slot_templates as permissive for select to authenticated using (((school_id IN ( SELECT private.user_school_ids() AS user_school_ids)) AND (private.can_schedule_desk(school_id) OR (instructor_id = ( SELECT auth.uid() AS uid)))));

alter table public.lessons force row level security;
alter table public.reservations force row level security;
alter table public.slot_templates force row level security;

revoke truncate, trigger, references on table
  public.lessons, public.reservations, public.slot_templates
  from anon, authenticated;

-- Live grants authenticated every privilege, including truncate. The lint allows
-- select, insert, update and delete, and RLS still decides those. These tables
-- were created with no grant for authenticated (auto_expose_new_tables is off).
grant select, insert, update, delete on table
  public.lessons, public.reservations, public.slot_templates
  to authenticated;
grant all on table
  public.lessons, public.reservations, public.slot_templates
  to service_role;

-- Foreign keys the scheduling migration left uncovered. create index if not exists
-- is a no-op when live already has an index with this name.
create index if not exists slot_templates_car_id_idx on public.slot_templates (car_id);
create index if not exists slot_templates_lot_id_idx on public.slot_templates (lot_id);
create index if not exists lessons_student_id_idx on public.lessons (student_id);
create index if not exists lessons_car_id_idx on public.lessons (car_id);
create index if not exists lessons_lot_id_idx on public.lessons (lot_id);
create index if not exists lessons_template_id_idx on public.lessons (template_id);
create index if not exists lessons_package_id_idx on public.lessons (package_id);
create index if not exists lessons_created_by_idx on public.lessons (created_by);
create index if not exists reservations_student_id_idx on public.reservations (student_id);
create index if not exists reservations_instructor_id_idx on public.reservations (instructor_id);
create index if not exists reservations_car_id_idx on public.reservations (car_id);
create index if not exists reservations_template_id_idx on public.reservations (template_id);
create index if not exists reservations_lesson_id_idx on public.reservations (lesson_id);

-- Schema lint rejects bare auth.uid(). These four policies are not schedule objects.
-- Rewrapping them is what lets supabase test db pass once the seed runs.
drop policy if exists "Users read own device_push_tokens" on public.device_push_tokens;
create policy "Users read own device_push_tokens"
  on public.device_push_tokens for select to authenticated
  using (user_id = ( SELECT auth.uid() AS uid));
drop policy if exists "Users upsert own device_push_tokens" on public.device_push_tokens;
create policy "Users upsert own device_push_tokens"
  on public.device_push_tokens for insert to authenticated
  with check (user_id = ( SELECT auth.uid() AS uid));
drop policy if exists "Users update own device_push_tokens" on public.device_push_tokens;
create policy "Users update own device_push_tokens"
  on public.device_push_tokens for update to authenticated
  using (user_id = ( SELECT auth.uid() AS uid))
  with check (user_id = ( SELECT auth.uid() AS uid));
drop policy if exists "Users delete own device_push_tokens" on public.device_push_tokens;
create policy "Users delete own device_push_tokens"
  on public.device_push_tokens for delete to authenticated
  using (user_id = ( SELECT auth.uid() AS uid));

-- Repo copy of this trigger still filters on starts_at. The column is start_at.
do $fix_leave$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'students_after_school_change'
      and pg_get_functiondef(p.oid) like '%starts_at%'
  ) then
    execute $fn$
      create or replace function private.students_after_school_change()
      returns trigger
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_via text := coalesce(nullif(current_setting('ll.join_via', true), ''), case when tg_op = 'INSERT' then 'school_created' else 'school_moved' end);
        v_reason text := coalesce(nullif(current_setting('ll.leave_reason', true), ''), 'moved');
      begin
        if tg_op = 'UPDATE' then
          if new.school_id is not distinct from old.school_id then return null; end if;
          update public.school_enrollments
             set left_at = now(), left_reason = v_reason, first_name = new.first_name, last_name = new.last_name
           where student_id = new.id and left_at is null;
          if old.school_id is not null then
            update public.lessons set status = 'cancelled', cancelled_at = now()
             where student_id = new.id and school_id = old.school_id and status = 'booked' and start_at > now();
          end if;
          update public.supervisors   set school_id = new.school_id where student_id = new.id;
          update public.family_links  set school_id = new.school_id where student_id = new.id;
          update public.family_invites set school_id = new.school_id where student_id = new.id;
          update public.drives set school_id = new.school_id
           where student_id = new.id and kind = 'practice' and locked_at is null and status not in ('signed', 'voided');
          update public.school_link_requests set status = 'cancelled', responded_at = now()
           where student_id = new.id and status = 'pending' and school_id is not distinct from new.school_id;
        end if;
        if new.school_id is not null then
          insert into public.school_enrollments (student_id, school_id, joined_via, first_name, last_name)
          values (new.id, new.school_id, v_via, new.first_name, new.last_name);
        end if;
        return null;
      end;
      $body$
    $fn$;
  end if;
end
$fix_leave$;

-- Catalog after the migration, still inside the rolled-back transaction.
select p.proname as function_name, md5(pg_get_functiondef(p.oid)) as repo_md5
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'accept_reservation','add_block','add_slot_template','book_lesson','decline_reservation',
    'mark_lesson','reassign_lesson','request_slot','school_schedule'
  )
order by 1;

select c.relname, c.relrowsecurity as rls, c.relforcerowsecurity as forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('lessons','reservations','slot_templates')
order by 1;

select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('lessons','reservations','slot_templates')
order by 1, 2;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('reservations','slot_templates')
  and column_name = 'updated_at'
order by 1;

rollback;
