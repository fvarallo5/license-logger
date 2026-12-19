-- Family reminders and per-school notification switches (A14, B08).
--
-- public.remind_family is the desk button. Owner, admin, and front desk with
-- Students access can queue one drive_pending email to each linked family
-- member who can sign and still wants email. A second call for that drive
-- waits 24 hours. The automatic pending-drive trigger keeps its own 10-minute
-- grace and does not count toward that limit.
--
-- schools.notify_settings holds two switches. Sign-off reminders start on.
-- The daily digest starts off and is stored for Settings; no job sends it yet.
-- Managers change the switches with public.update_notify_settings.

alter table public.schools
  add column notify_settings jsonb not null
    default jsonb_build_object('signoff_reminders', true, 'daily_digest', false);

alter table public.schools
  add constraint schools_notify_settings_shape check (
    jsonb_typeof(notify_settings) = 'object'
    and notify_settings ? 'signoff_reminders'
    and notify_settings ? 'daily_digest'
    and jsonb_typeof(notify_settings -> 'signoff_reminders') = 'boolean'
    and jsonb_typeof(notify_settings -> 'daily_digest') = 'boolean'
    and notify_settings - 'signoff_reminders' - 'daily_digest' = '{}'::jsonb
  );

comment on column public.schools.notify_settings is
  'signoff_reminders (default true) gates automatic and desk family reminders. daily_digest (default false) is stored for Settings; no digest job reads it yet.';

-- The pending-drive trigger already queues drive_pending. It now stays quiet
-- when the school has turned sign-off reminders off. Independent students
-- (no school) keep the reminder.
create or replace function private.notify_drive_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pending' and new.kind = 'practice'
     and (tg_op = 'INSERT' or old.status is distinct from 'pending')
     and coalesce((
       select (s.notify_settings ->> 'signoff_reminders')::boolean
         from public.schools s
        where s.id = new.school_id
     ), true) then
    insert into private.notification_outbox (idempotency_key, kind, to_user_id, payload, next_attempt_at)
    select 'drive_pending:' || new.id || ':' || f.user_id, 'drive_pending', f.user_id,
           jsonb_build_object('drive_id', new.id, 'student_id', new.student_id,
                              'minutes', new.duration_minutes, 'night_minutes', new.night_minutes,
                              'local_date', new.local_date),
           now() + interval '10 minutes'
      from public.family_links f
      join public.profiles p on p.id = f.user_id and p.notify_email
     where f.student_id = new.student_id and f.status = 'active' and f.can_sign
    on conflict (idempotency_key) do nothing;
  end if;
  return null;
end;
$$;

revoke all on function private.notify_drive_pending() from public, anon, authenticated;

create or replace function public.remind_family(p_drive_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_drive public.drives%rowtype;
  v_on boolean;
  v_stamp text;
  v_count integer;
begin
  select *
    into v_drive
    from public.drives d
   where d.id = p_drive_id
   for update;

  if not found
     or v_drive.school_id is null
     or v_drive.school_id not in (select private.desk_school_ids()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select (s.notify_settings ->> 'signoff_reminders')::boolean
    into v_on
    from public.schools s
   where s.id = v_drive.school_id;

  if not coalesce(v_on, true) then
    raise exception 'Sign-off reminders are off for this school.' using errcode = 'P0001';
  end if;

  if v_drive.kind is distinct from 'practice' then
    raise exception 'Family reminders are for practice drives.' using errcode = 'P0002';
  end if;

  if v_drive.status is distinct from 'pending' then
    raise exception 'Only a drive waiting for a signature can be reminded.' using errcode = 'P0002';
  end if;

  -- Manual reminders only. The automatic grace-period row uses another key
  -- and does not use up this drive's once-per-24-hours desk reminder.
  if exists (
    select 1
      from private.notification_outbox o
     where o.kind = 'drive_pending'
       and o.idempotency_key like 'drive_pending:manual:' || p_drive_id::text || ':%'
       and o.created_at > now() - interval '24 hours'
  ) then
    raise exception 'A reminder was already sent for this drive. Wait 24 hours, then try again.'
      using errcode = '54000';
  end if;

  v_stamp := to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISSMS');

  insert into private.notification_outbox (idempotency_key, kind, to_user_id, payload, next_attempt_at)
  select 'drive_pending:manual:' || p_drive_id::text || ':' || f.user_id::text || ':' || v_stamp,
         'drive_pending',
         f.user_id,
         jsonb_build_object(
           'drive_id', v_drive.id,
           'student_id', v_drive.student_id,
           'minutes', v_drive.duration_minutes,
           'night_minutes', v_drive.night_minutes,
           'local_date', v_drive.local_date
         ),
         now()
    from public.family_links f
    join public.profiles p on p.id = f.user_id and p.notify_email
   where f.student_id = v_drive.student_id
     and f.status = 'active'
     and f.can_sign
  on conflict (idempotency_key) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.remind_family(uuid) from public, anon;
grant execute on function public.remind_family(uuid) to authenticated;

create or replace function public.update_notify_settings(p_school_id uuid, p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
begin
  if not private.is_school_manager(p_school_id) then
    raise exception 'Only an owner or admin can change notification settings' using errcode = '42501';
  end if;

  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'Notification settings must be an object.' using errcode = '22023';
  end if;

  if p_settings - 'signoff_reminders' - 'daily_digest' <> '{}'::jsonb then
    raise exception 'Unknown notification setting.' using errcode = '22023';
  end if;

  if p_settings ? 'signoff_reminders'
     and jsonb_typeof(p_settings -> 'signoff_reminders') <> 'boolean' then
    raise exception 'Sign-off reminders must be on or off.' using errcode = '22023';
  end if;

  if p_settings ? 'daily_digest'
     and jsonb_typeof(p_settings -> 'daily_digest') <> 'boolean' then
    raise exception 'Daily digest must be on or off.' using errcode = '22023';
  end if;

  update public.schools
     set notify_settings = notify_settings || p_settings
   where id = p_school_id
  returning notify_settings into v_settings;

  return v_settings;
end;
$$;

revoke all on function public.update_notify_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_notify_settings(uuid, jsonb) to authenticated;
