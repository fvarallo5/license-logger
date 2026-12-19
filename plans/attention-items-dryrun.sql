-- Dry run: needs attention (20261219190000_attention_items.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: private.attention_rows(uuid), public.attention_items(uuid, int),
--   public.attention_counts(uuid), and four partial indexes on drives and lessons.
-- Drops: nothing.
-- Replaces: those three functions if this file is applied twice (create or replace).
-- Grants: execute to authenticated only. Execute is revoked from public and anon.
-- The list is security invoker, so each source table's RLS still applies.

begin;

-- Needs Attention for Today and the bell (A11, B04).
--
-- One security-invoker read, so each source table's RLS still applies.
-- attention_items is the list (newest first). attention_counts is the badge,
-- and it is not capped by the list limit.
--
-- Kinds:
--   drive_waiting_school   lesson drives still pending
--   drive_waiting_family   practice drives pending more than 48 hours after they ended
--   request_new            reservations still 'requested' (the pending status book_lesson uses)
--   lesson_unmarked        booked, not blocked, ended more than 30 minutes ago
--   lesson_no_car          booked, not blocked, no car, starts within 24 hours
--   staff_license_expiring license_expires within 30 days, or already past
--   car_due                service, inspection, registration, or insurance within 30 days, or past
--   invoice_overdue        open or partially paid, due date past, balance left (pay access only)
--   student_milestone      1 to 120 minutes short of the state total or the night total
--
-- Who sees what, on top of RLS:
--   A caller who is not a member of p_school_id gets nothing.
--   Desk (owner, admin, front desk with students access) sees the school's rows.
--   An instructor sees rows about their own lessons and students: RLS already
--   limits lessons, reservations, drives, and students. Licenses are only their
--   own row. Cars are only cars assigned to them.
--   Invoices are returned only when the caller has pay access. A parent who can
--   read an invoice through RLS does not see it here.
--
-- Milestone hours come from students.practice_hours and night_hours (the roster
-- columns the drive trigger keeps current, including hours a school typed in).
-- This read does not rescan drives to recompute them.
-- Blocked time is not an unmarked lesson and does not need a car.
-- Severity is 'high' or 'medium'.

create index if not exists drives_attention_lesson_pending_idx
  on public.drives (school_id, ended_at)
  where status = 'pending' and kind = 'lesson';

create index if not exists drives_attention_practice_pending_idx
  on public.drives (school_id, ended_at)
  where status = 'pending' and kind = 'practice';

create index if not exists lessons_attention_unmarked_idx
  on public.lessons (school_id, end_at)
  where status = 'booked' and kind <> 'blocked';

create index if not exists lessons_attention_nocar_idx
  on public.lessons (school_id, start_at)
  where status = 'booked' and car_id is null and kind <> 'blocked';

create or replace function private.attention_rows(p_school_id uuid)
returns table (
  kind text,
  entity text,
  entity_id uuid,
  args jsonb,
  happened_at timestamptz,
  severity text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with gate as (
    select
      p_school_id as school_id,
      (select auth.uid()) as uid,
      (p_school_id in (select private.desk_school_ids())) as is_desk,
      (p_school_id in (select private.pay_school_ids())) as is_pay
    where p_school_id in (select private.user_school_ids())
  )
  select
    'drive_waiting_school'::text,
    'drives'::text,
    d.id,
    jsonb_build_object(
      'student_id', d.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'started_at', d.started_at,
      'ended_at', d.ended_at
    ),
    d.ended_at,
    'high'::text
  from gate g
  join public.drives d on d.school_id = g.school_id
  left join public.students s on s.id = d.student_id
  where d.status = 'pending'
    and d.kind = 'lesson'

  union all
  select
    'drive_waiting_family'::text,
    'drives'::text,
    d.id,
    jsonb_build_object(
      'student_id', d.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'started_at', d.started_at,
      'ended_at', d.ended_at
    ),
    d.ended_at,
    'medium'::text
  from gate g
  join public.drives d on d.school_id = g.school_id
  left join public.students s on s.id = d.student_id
  where d.status = 'pending'
    and d.kind = 'practice'
    and d.ended_at < now() - interval '48 hours'

  union all
  select
    'request_new'::text,
    'reservations'::text,
    r.id,
    jsonb_build_object(
      'student_id', r.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'instructor_id', r.instructor_id,
      'start_at', r.start_at,
      'end_at', r.end_at
    ),
    r.created_at,
    'medium'::text
  from gate g
  join public.reservations r on r.school_id = g.school_id
  left join public.students s on s.id = r.student_id
  where r.status = 'requested'

  union all
  select
    'lesson_unmarked'::text,
    'lessons'::text,
    l.id,
    jsonb_build_object(
      'student_id', l.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'instructor_id', l.instructor_id,
      'start_at', l.start_at,
      'end_at', l.end_at,
      'car_id', l.car_id
    ),
    l.end_at,
    'high'::text
  from gate g
  join public.lessons l on l.school_id = g.school_id
  left join public.students s on s.id = l.student_id
  where l.status = 'booked'
    and l.kind <> 'blocked'
    and l.end_at < now() - interval '30 minutes'

  union all
  select
    'lesson_no_car'::text,
    'lessons'::text,
    l.id,
    jsonb_build_object(
      'student_id', l.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'instructor_id', l.instructor_id,
      'start_at', l.start_at,
      'end_at', l.end_at
    ),
    l.start_at,
    'high'::text
  from gate g
  join public.lessons l on l.school_id = g.school_id
  left join public.students s on s.id = l.student_id
  where l.status = 'booked'
    and l.kind <> 'blocked'
    and l.car_id is null
    and l.start_at >= now()
    and l.start_at <= now() + interval '24 hours'

  union all
  select
    'staff_license_expiring'::text,
    'school_members'::text,
    m.user_id,
    jsonb_build_object(
      'user_id', m.user_id,
      'full_name', p.full_name,
      'role', m.role,
      'license_expires', m.license_expires,
      'days_left', (m.license_expires - current_date)
    ),
    m.license_expires::timestamp at time zone 'UTC',
    case when m.license_expires < current_date then 'high' else 'medium' end
  from gate g
  join public.school_members m on m.school_id = g.school_id
  left join public.profiles p on p.id = m.user_id
  where m.license_expires is not null
    and m.license_expires <= current_date + 30
    and (g.is_desk or m.user_id = g.uid)

  union all
  select
    'car_due'::text,
    'cars'::text,
    c.id,
    jsonb_build_object(
      'name', c.name,
      'plate', c.plate,
      'assigned_user_id', c.assigned_user_id
    ) || due.dues,
    due.due_on::timestamp at time zone 'UTC',
    case when due.past then 'high' else 'medium' end
  from gate g
  join public.cars c on c.school_id = g.school_id
  join lateral (
    select
      min(x.due_on) as due_on,
      bool_or(x.due_on < current_date) as past,
      jsonb_object_agg(x.label, x.due_on) as dues
    from (
      values
        ('service'::text, c.service_due),
        ('inspection', c.inspect_due),
        ('registration', c.reg_due),
        ('insurance', c.ins_due)
    ) as x(label, due_on)
    where x.due_on is not null
      and x.due_on <= current_date + 30
  ) due on due.due_on is not null
  where g.is_desk or c.assigned_user_id = g.uid

  union all
  select
    'invoice_overdue'::text,
    'invoices'::text,
    i.id,
    jsonb_build_object(
      'student_id', i.student_id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'doc_number', i.doc_number,
      'due_date', i.due_date,
      'balance', i.balance,
      'status', i.status
    ),
    i.due_date::timestamp at time zone 'UTC',
    'high'::text
  from gate g
  join public.invoices i on i.school_id = g.school_id
  left join public.students s on s.id = i.student_id
  where g.is_pay
    and i.status in ('open', 'partially_paid')
    and i.due_date is not null
    and i.due_date < current_date
    and i.balance > 0

  union all
  select
    'student_milestone'::text,
    'students'::text,
    s.id,
    jsonb_build_object(
      'student_id', s.id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'instructor_id', s.instructor_id,
      'requirements', gap.requirements
    ),
    s.updated_at,
    'medium'::text
  from gate g
  join public.students s on s.school_id = g.school_id
  join public.state_rule_sets rs on rs.id = private.rule_for_student(s.id)
  join lateral (
    select jsonb_agg(
             jsonb_build_object(
               'requirement', near.requirement,
               'remaining_minutes', near.remaining_minutes,
               'target_minutes', near.target_minutes
             )
             order by near.remaining_minutes, near.requirement
           ) as requirements
      from (
        select 'total'::text as requirement,
               rs.total_minutes as target_minutes,
               round(rs.total_minutes - (s.practice_hours * 60))::int as remaining_minutes
         where rs.total_minutes is not null
        union all
        select 'night'::text,
               rs.night_minutes,
               round(rs.night_minutes - (s.night_hours * 60))::int
         where rs.night_minutes is not null
      ) near
     where near.target_minutes > 0
       and near.remaining_minutes > 0
       and near.remaining_minutes <= 120
  ) gap on gap.requirements is not null;
$$;

create or replace function public.attention_items(
  p_school_id uuid,
  p_limit int default 50
)
returns table (
  kind text,
  entity text,
  entity_id uuid,
  args jsonb,
  happened_at timestamptz,
  severity text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select kind, entity, entity_id, args, happened_at, severity
    from private.attention_rows(p_school_id)
   order by happened_at desc, kind, entity_id
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

create or replace function public.attention_counts(p_school_id uuid)
returns table (kind text, total int)
language sql
stable
security invoker
set search_path = ''
as $$
  select k.kind, coalesce(c.total, 0)::int
    from (
      values
        (1, 'drive_waiting_school'::text),
        (2, 'drive_waiting_family'),
        (3, 'request_new'),
        (4, 'lesson_unmarked'),
        (5, 'lesson_no_car'),
        (6, 'staff_license_expiring'),
        (7, 'car_due'),
        (8, 'invoice_overdue'),
        (9, 'student_milestone')
    ) as k(ord, kind)
    left join (
      select r.kind, count(*)::int as total
        from private.attention_rows(p_school_id) r
       group by r.kind
    ) c on c.kind = k.kind
   order by k.ord;
$$;

revoke all on function private.attention_rows(uuid) from public, anon;
revoke all on function public.attention_items(uuid, int) from public, anon;
revoke all on function public.attention_counts(uuid) from public, anon;
grant execute on function private.attention_rows(uuid) to authenticated;
grant execute on function public.attention_items(uuid, int) to authenticated;
grant execute on function public.attention_counts(uuid) to authenticated;

-- Catalog: invoker, pinned search_path, anon cannot execute, indexes exist.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'public' and p.proname in ('attention_items', 'attention_counts'))
    or (n.nspname = 'private' and p.proname = 'attention_rows')
 order by n.nspname, p.proname;

select p.proname,
       r.rolname,
       has_function_privilege(r.rolname, p.oid, 'execute') as can_execute
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated')) as r(rolname)
 where n.nspname = 'public'
   and p.proname in ('attention_items', 'attention_counts')
 order by p.proname, r.rolname;

select p.proname,
       coalesce(a.privilege_type, '(no public grant)') as public_privilege
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  left join lateral aclexplode(p.proacl) a on a.grantee = 0
 where n.nspname = 'public'
   and p.proname in ('attention_items', 'attention_counts')
 order by p.proname;

select indexname, indexdef
  from pg_indexes
 where schemaname = 'public'
   and indexname like '%attention%'
 order by indexname;

rollback;
