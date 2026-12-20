-- Dry run: full-time drive credit, recorded mileage, and skills (20261220120000_drive_credit_skills.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept. It does not call recompute.
--
-- Creates: schools.night_start, schools.night_end,
--   public.skill_catalog, public.skill_hides, public.drive_skills,
--   private.drive_clock_credit, private.school_night_window,
--   private.drive_credit_preview, private.recompute_drive_credit,
--   private.can_set_drive_skills, public.set_drive_skills, public.student_skill_progress.
-- Replaces: private.drives_before_write, public.list_drives, public.pending_signoffs,
--   public.family_pending_drives.
-- Drops: the previous signatures of those three list functions (recreated below).
-- Grants: catalog and drive_skills to authenticated. set_drive_skills and
--   student_skill_progress to authenticated. Clock helpers to authenticated
--   because the drive trigger is invoker. recompute and the preview stay
--   revoked from public, anon, and authenticated (Frank runs them as the owner).
--
-- After review, Frank can apply the new credit to unsigned drives only:
--   select private.recompute_drive_credit(drive_id) from private.drive_credit_preview();

begin;

-- Full-time drive credit, recorded mileage, and skills trained (B10).
--
-- A drive's credited minutes are its end minus its start. The phone's minutes
-- are not trusted. Miles stay on the drive (distance, to 1 decimal) and do not
-- change the credit. Night minutes use the school's night window (default
-- 6:00 PM to 6:00 AM, the same window the phone already used).
--
-- Signed and voided drives are left as they were. Frank reviews unsigned
-- drives with `select * from private.drive_credit_preview()` and, if he wants
-- the new credit, runs `select private.recompute_drive_credit(drive_id)`.
-- This migration does not call recompute.

alter table public.schools
  add column night_start time not null default time '18:00',
  add column night_end time not null default time '06:00';

comment on column public.schools.night_start is
  'Local time of day when night driving starts. Default 18:00. Equal to night_end means the school counts no night minutes.';
comment on column public.schools.night_end is
  'Local time of day when night driving ends. Default 06:00.';

-- Clock credit for one drive. No table reads. Night is the part of the clock
-- inside [night_start, night_end), overnight when start is later than end.
create or replace function private.drive_clock_credit(
  p_started timestamptz,
  p_ended timestamptz,
  p_tz text,
  p_night_start time,
  p_night_end time
) returns table (duration_minutes int, night_minutes int)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_total numeric;
  v_night numeric := 0;
  v_cursor timestamp;
  v_end timestamp;
  v_midnight timestamp;
  v_start_b timestamp;
  v_end_b timestamp;
  v_next timestamp;
  v_slice timestamp;
  v_min int;
  v_ns int;
  v_ne int;
  v_guard int := 0;
  v_is_night boolean;
begin
  duration_minutes := 0;
  night_minutes := 0;
  if p_ended is null or p_ended <= p_started then
    return next;
    return;
  end if;
  v_total := extract(epoch from (p_ended - p_started));
  v_cursor := p_started at time zone coalesce(nullif(btrim(p_tz), ''), 'UTC');
  v_end := p_ended at time zone coalesce(nullif(btrim(p_tz), ''), 'UTC');
  v_ns := extract(hour from p_night_start)::int * 60 + extract(minute from p_night_start)::int;
  v_ne := extract(hour from p_night_end)::int * 60 + extract(minute from p_night_end)::int;
  while v_cursor < v_end and v_guard < 96 loop
    v_guard := v_guard + 1;
    v_midnight := date_trunc('day', v_cursor);
    v_start_b := v_midnight + p_night_start;
    v_end_b := v_midnight + p_night_end;
    v_next := v_midnight + interval '1 day';
    v_slice := v_end;
    if v_start_b > v_cursor and v_start_b < v_slice then v_slice := v_start_b; end if;
    if v_end_b > v_cursor and v_end_b < v_slice then v_slice := v_end_b; end if;
    if v_next > v_cursor and v_next < v_slice then v_slice := v_next; end if;
    if v_slice <= v_cursor then
      v_slice := v_cursor + interval '1 second';
    end if;
    v_min := extract(hour from v_cursor)::int * 60 + extract(minute from v_cursor)::int;
    if v_ns = v_ne then
      v_is_night := false;
    elsif v_ns > v_ne then
      v_is_night := v_min >= v_ns or v_min < v_ne;
    else
      v_is_night := v_min >= v_ns and v_min < v_ne;
    end if;
    if v_is_night then
      v_night := v_night + extract(epoch from (v_slice - v_cursor));
    end if;
    v_cursor := v_slice;
  end loop;
  duration_minutes := least(1440, greatest(0, round(v_total / 60.0)::int));
  night_minutes := least(duration_minutes, greatest(0, round(v_night / 60.0)::int));
  return next;
end;
$$;

revoke all on function private.drive_clock_credit(timestamptz, timestamptz, text, time, time) from public, anon;
grant execute on function private.drive_clock_credit(timestamptz, timestamptz, text, time, time) to authenticated;

-- Security definer so the drive trigger can read the window even when the
-- writer cannot select the school row. Returns no row when the school is missing.
create or replace function private.school_night_window(p_school_id uuid)
returns table (night_start time, night_end time)
language sql
stable
security definer
set search_path = ''
as $$
  select s.night_start, s.night_end
    from public.schools s
   where s.id = p_school_id;
$$;

revoke all on function private.school_night_window(uuid) from public, anon;
grant execute on function private.school_night_window(uuid) to authenticated;

-- App writes (authenticated / anon) get server minutes and miles rounded to
-- 1 decimal. Trusted writers (seed, tests, recompute) keep the values they set.
-- Signed rows are not rewritten: a note edit must not move a locked total.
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
    end if;
  else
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

-- What each unsigned, finished drive would become. Does not write.
create or replace function private.drive_credit_preview()
returns table (
  drive_id uuid,
  student_id uuid,
  school_id uuid,
  status text,
  old_minutes int,
  new_minutes int,
  old_night int,
  new_night int,
  distance_miles numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.student_id, d.school_id, d.status,
         d.duration_minutes, c.duration_minutes,
         d.night_minutes, c.night_minutes,
         d.distance_miles
    from public.drives d
    join lateral (
      select coalesce(w.night_start, time '18:00') as night_start,
             coalesce(w.night_end, time '06:00') as night_end
        from (select 1) as one
        left join lateral private.school_night_window(d.school_id) w on true
    ) w on true
    join lateral private.drive_clock_credit(
      d.started_at, d.ended_at, d.tz, w.night_start, w.night_end
    ) c on true
   where d.locked_at is null
     and d.status not in ('signed', 'voided')
     and d.ended_at is not null
   order by d.started_at, d.id;
$$;

revoke all on function private.drive_credit_preview() from public, anon, authenticated;

-- Rewrite one unsigned drive. Refuses a signed or voided drive.
create or replace function private.recompute_drive_credit(p_drive_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.drives;
  v_ns time;
  v_ne time;
  v_minutes int;
  v_night int;
begin
  select * into d from public.drives where id = p_drive_id for update;
  if d.id is null then
    raise exception 'Drive not found' using errcode = 'P0002';
  end if;
  if d.locked_at is not null or d.status in ('signed', 'voided') then
    raise exception 'Signed drives are not recomputed' using errcode = '42501';
  end if;
  if d.ended_at is null then
    return;
  end if;
  select w.night_start, w.night_end into v_ns, v_ne
    from private.school_night_window(d.school_id) w;
  if v_ns is null then
    v_ns := time '18:00';
    v_ne := time '06:00';
  end if;
  select c.duration_minutes, c.night_minutes into v_minutes, v_night
    from private.drive_clock_credit(d.started_at, d.ended_at, d.tz, v_ns, v_ne) c;
  update public.drives
     set duration_minutes = v_minutes,
         night_minutes = v_night
   where id = d.id;
end;
$$;

revoke all on function private.recompute_drive_credit(uuid) from public, anon, authenticated;

comment on column public.drives.distance_miles is
  'Miles driven, to 1 decimal. Distance only: it does not change credited minutes.';

-- ---------------------------------------------------------------------------
-- Skills catalog. school_id null is the built-in list. A school adds its own
-- rows and hides a built-in with skill_hides (active on a built-in is global).
-- ---------------------------------------------------------------------------
create table public.skill_catalog (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index skill_catalog_builtin_label_idx
  on public.skill_catalog (lower(label))
  where school_id is null;
create unique index skill_catalog_school_label_idx
  on public.skill_catalog (school_id, lower(label))
  where school_id is not null;
create index skill_catalog_school_sort_idx
  on public.skill_catalog (school_id, sort, label);

create trigger skill_catalog_touch
  before update on public.skill_catalog
  for each row execute function private.touch_updated_at();

insert into public.skill_catalog (id, school_id, label, sort, active)
select extensions.uuid_generate_v5(
         '6ba7b811-9dad-11d1-80b4-00c04fd430c8'::uuid,
         'licenselogger-skill:' || v.label
       ),
       null,
       v.label,
       v.sort,
       true
  from (values
    (10, 'Parallel parking'),
    (20, 'Angle parking'),
    (30, 'Perpendicular parking'),
    (40, 'Backing up'),
    (50, 'Three-point turn'),
    (60, 'Lane changes'),
    (70, 'Highway merging'),
    (80, 'Intersections and right of way'),
    (90, 'Roundabouts'),
    (100, 'Residential streets'),
    (110, 'School zones'),
    (120, 'Railroad crossings'),
    (130, 'Night driving'),
    (140, 'Rain or bad weather')
  ) as v(sort, label);

create table public.skill_hides (
  school_id uuid not null references public.schools (id) on delete cascade,
  skill_id uuid not null references public.skill_catalog (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (school_id, skill_id)
);

create index skill_hides_skill_idx on public.skill_hides (skill_id);

create trigger skill_hides_touch
  before update on public.skill_hides
  for each row execute function private.touch_updated_at();

-- Only a built-in can be hidden. A school's own skill uses active = false.
create or replace function private.skill_hides_builtin_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.skill_catalog c
     where c.id = new.skill_id and c.school_id is null
  ) then
    raise exception 'Only a built-in skill can be hidden' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.skill_hides_builtin_only() from public, anon, authenticated;

create trigger skill_hides_builtin_only
  before insert or update on public.skill_hides
  for each row execute function private.skill_hides_builtin_only();

create table public.drive_skills (
  drive_id uuid not null references public.drives (id) on delete cascade,
  skill_id uuid not null references public.skill_catalog (id) on delete restrict,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (drive_id, skill_id)
);

create index drive_skills_skill_idx on public.drive_skills (skill_id);
create index drive_skills_added_by_idx on public.drive_skills (added_by);

create trigger drive_skills_touch
  before update on public.drive_skills
  for each row execute function private.touch_updated_at();

-- The sign-off lock. A signed drive keeps the skills it had.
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
    raise exception 'Drive not found' using errcode = 'P0002';
  end if;
  if d.locked_at is not null or d.status = 'signed' then
    raise exception 'This drive is signed and locked' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and current_user in ('authenticated', 'anon') then
    new.added_by := (select auth.uid());
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.drive_skills_guard() from public, anon, authenticated;

create trigger drive_skills_guard
  before insert or update or delete on public.drive_skills
  for each row execute function private.drive_skills_guard();

-- Who may replace the skill set on a drive that is not signed yet.
create or replace function private.can_set_drive_skills(p_drive_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.drives d
      join public.students s on s.id = d.student_id
     where d.id = p_drive_id
       and d.locked_at is null
       and d.status <> 'signed'
       and (select auth.uid()) is not null
       and not private.is_anonymous()
       and (
         s.user_id = (select auth.uid())
         or (
           d.kind = 'lesson'
           and (
             s.instructor_id = (select auth.uid())
             or exists (
               select 1 from public.lessons l
                where l.drive_id = d.id and l.instructor_id = (select auth.uid())
             )
           )
         )
         or (
           d.kind = 'practice'
           and d.status = 'pending'
           and exists (
             select 1 from public.family_links f
              where f.student_id = d.student_id
                and f.user_id = (select auth.uid())
                and f.status = 'active'
                and f.can_sign
           )
         )
       )
  );
$$;

revoke all on function private.can_set_drive_skills(uuid) from public, anon;
grant execute on function private.can_set_drive_skills(uuid) to authenticated;

alter table public.skill_catalog enable row level security;
alter table public.skill_catalog force row level security;
alter table public.skill_hides enable row level security;
alter table public.skill_hides force row level security;
alter table public.drive_skills enable row level security;
alter table public.drive_skills force row level security;

create policy skill_catalog_select on public.skill_catalog
  for select to authenticated
  using (
    school_id is null
    or school_id in (select private.user_school_ids())
    or school_id in (select private.linked_school_ids())
  );

create policy skill_catalog_insert on public.skill_catalog
  for insert to authenticated
  with check (
    school_id is not null
    and school_id in (select private.manager_school_ids())
  );

create policy skill_catalog_update on public.skill_catalog
  for update to authenticated
  using (
    school_id is not null
    and school_id in (select private.manager_school_ids())
  )
  with check (
    school_id is not null
    and school_id in (select private.manager_school_ids())
  );

create policy skill_catalog_delete on public.skill_catalog
  for delete to authenticated
  using (
    school_id is not null
    and school_id in (select private.manager_school_ids())
  );

create policy skill_hides_select on public.skill_hides
  for select to authenticated
  using (
    school_id in (select private.user_school_ids())
    or school_id in (select private.linked_school_ids())
  );

create policy skill_hides_insert on public.skill_hides
  for insert to authenticated
  with check (school_id in (select private.manager_school_ids()));

create policy skill_hides_update on public.skill_hides
  for update to authenticated
  using (school_id in (select private.manager_school_ids()))
  with check (school_id in (select private.manager_school_ids()));

create policy skill_hides_delete on public.skill_hides
  for delete to authenticated
  using (school_id in (select private.manager_school_ids()));

create policy drive_skills_select on public.drive_skills
  for select to authenticated
  using (
    exists (
      select 1 from public.drives d
       where d.id = drive_id
         and (
           d.student_id in (select private.visible_student_ids())
           or d.school_id in (select private.desk_school_ids())
         )
    )
  );

create policy drive_skills_insert on public.drive_skills
  for insert to authenticated
  with check ((select private.can_set_drive_skills(drive_id)));

create policy drive_skills_update on public.drive_skills
  for update to authenticated
  using ((select private.can_set_drive_skills(drive_id)))
  with check ((select private.can_set_drive_skills(drive_id)));

create policy drive_skills_delete on public.drive_skills
  for delete to authenticated
  using ((select private.can_set_drive_skills(drive_id)));

revoke all on table public.skill_catalog from public, anon, authenticated;
revoke all on table public.skill_hides from public, anon, authenticated;
revoke all on table public.drive_skills from public, anon, authenticated;
grant select, insert, update, delete on table public.skill_catalog to authenticated;
grant select, insert, update, delete on table public.skill_hides to authenticated;
grant select, insert, update, delete on table public.drive_skills to authenticated;

create or replace function public.set_drive_skills(p_drive_id uuid, p_skill_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.drives;
  uid uuid := (select auth.uid());
  v_ids uuid[];
  v_count int;
  v_bad int;
begin
  if uid is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  select * into d from public.drives where id = p_drive_id for update;
  if d.id is null or not private.can_view_student(d.student_id) then
    raise exception 'Drive not found' using errcode = 'P0002';
  end if;
  if d.locked_at is not null or d.status = 'signed' then
    raise exception 'This drive is signed and locked' using errcode = '42501';
  end if;
  if not private.can_set_drive_skills(d.id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[])
    into v_ids
    from unnest(coalesce(p_skill_ids, '{}'::uuid[])) as x
   where x is not null;
  v_count := coalesce(cardinality(v_ids), 0);
  if v_count > 30 then
    raise exception 'At most 30 skills' using errcode = '22023';
  end if;
  select count(*) into v_bad
    from unnest(v_ids) as x
   where not exists (
     select 1 from public.skill_catalog c
      where c.id = x
        and c.active
        and (
          (
            c.school_id is null
            and not exists (
              select 1 from public.skill_hides h
               where h.skill_id = c.id and h.school_id is not distinct from d.school_id
            )
          )
          or (d.school_id is not null and c.school_id = d.school_id)
        )
   );
  if v_bad > 0 then
    raise exception 'Unknown skill' using errcode = '22023';
  end if;

  delete from public.drive_skills ds
   where ds.drive_id = d.id
     and not (ds.skill_id = any (v_ids));
  insert into public.drive_skills (drive_id, skill_id, added_by)
  select d.id, x, uid
    from unnest(v_ids) as x
   where not exists (
     select 1 from public.drive_skills ds
      where ds.drive_id = d.id and ds.skill_id = x
   );
end;
$$;

revoke all on function public.set_drive_skills(uuid, uuid[]) from public, anon;
grant execute on function public.set_drive_skills(uuid, uuid[]) to authenticated;

create or replace function public.student_skill_progress(p_student_id uuid)
returns table (
  skill_id uuid,
  label text,
  sort int,
  times_practiced int,
  last_practiced date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_school uuid;
begin
  if (select auth.uid()) is null or private.is_anonymous() then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if not private.can_view_student(p_student_id) then
    raise exception 'Student not found' using errcode = 'P0002';
  end if;
  select s.school_id into v_school from public.students s where s.id = p_student_id;
  return query
  select c.id, c.label, c.sort,
         coalesce(p.times_practiced, 0)::int,
         p.last_practiced
    from public.skill_catalog c
    left join (
      select ds.skill_id,
             count(*)::int as times_practiced,
             max(dr.local_date) as last_practiced
        from public.drive_skills ds
        join public.drives dr on dr.id = ds.drive_id
       where dr.student_id = p_student_id
         and dr.status in ('pending', 'signed')
       group by ds.skill_id
    ) p on p.skill_id = c.id
   where c.active
     and (
       (
         c.school_id is null
         and not exists (
           select 1 from public.skill_hides h
            where h.skill_id = c.id and h.school_id is not distinct from v_school
         )
       )
       or (v_school is not null and c.school_id = v_school)
     )
   order by c.sort, c.label;
end;
$$;

revoke all on function public.student_skill_progress(uuid) from public, anon;
grant execute on function public.student_skill_progress(uuid) to authenticated;

-- Logs: miles were already on these lists. skill_labels is the catalog set
-- for this drive (the free-text skills array on the drive is unchanged).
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
  has_route boolean, locked_at timestamptz, weather_minutes int, skill_labels text[]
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
         ), '{}'::text[])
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
  skill_labels text[]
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
         ), '{}'::text[])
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
  skill_labels text[]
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
         ), '{}'::text[])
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


-- Catalog: tables, forced RLS, one policy per action, seeded skills.
select c.relname, c.relrowsecurity, c.relforcerowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relname in ('skill_catalog', 'skill_hides', 'drive_skills')
 order by 1;

select c.relname, pol.polname, pol.polcmd
  from pg_policy pol
  join pg_class c on c.oid = pol.polrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relname in ('skill_catalog', 'skill_hides', 'drive_skills')
 order by 1, 2;

select label, sort from public.skill_catalog where school_id is null order by sort;

select p.proname, p.prosecdef, p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (
   ('private', 'drive_clock_credit'),
   ('private', 'school_night_window'),
   ('private', 'recompute_drive_credit'),
   ('private', 'drive_credit_preview'),
   ('private', 'can_set_drive_skills'),
   ('public', 'set_drive_skills'),
   ('public', 'student_skill_progress')
 )
 order by 1;

select has_function_privilege('authenticated', 'public.set_drive_skills(uuid, uuid[])', 'execute') as auth_set,
       has_function_privilege('anon', 'public.set_drive_skills(uuid, uuid[])', 'execute') as anon_set,
       has_function_privilege('authenticated', 'public.student_skill_progress(uuid)', 'execute') as auth_progress,
       has_function_privilege('anon', 'private.recompute_drive_credit(uuid)', 'execute') as anon_recompute,
       has_function_privilege('authenticated', 'private.recompute_drive_credit(uuid)', 'execute') as auth_recompute,
       has_function_privilege('authenticated', 'private.drive_credit_preview()', 'execute') as auth_preview;

-- What each unsigned finished drive would change to. Does not write.
select * from private.drive_credit_preview();

rollback;
