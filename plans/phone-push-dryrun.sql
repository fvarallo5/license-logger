-- Dry run: phone push tokens, preferences, and outbox rows (20261223233000_phone_push.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.notification_preferences,
--   public.register_device_token(text, text),
--   public.unregister_device_token(text, text),
--   public.my_notification_preferences(),
--   public.set_notification_preferences(jsonb),
--   public.svc_phone_tokens(uuid, text),
--   private.phone_allowed(uuid, text),
--   private.enqueue_phone(text, text, uuid, jsonb, text),
--   private.notify_drive_signed(), private.notify_drive_rejected(),
--   private.notify_family_invite().
-- Replaces: private.notify_drive_pending(), public.remind_family(uuid),
--   public.svc_claim_notifications(int), public.svc_finish_notification.
-- Drops: the previous svc_claim_notifications(int) and
--   svc_finish_notification(uuid, boolean, text), replaced by the versions below.
--   Also drops and recreates the notification_outbox kind check.
-- Grants: the four app RPCs to authenticated only. The svc_* functions to
--   service_role only. Execute is revoked from public and anon.

begin;

-- Phone push for the three family notices (M06, from the unbuilt plan B14).
--
-- register_device_token / unregister_device_token store an iOS or Android
-- token on device_push_tokens for the signed-in user. Web push stays on
-- register_web_push.
--
-- notification_preferences is one row per account. Missing row means every
-- type is on. drive_pending is a drive waiting for sign-off. drive_result
-- is a sign-off or a rejection. family_invite is an invite whose email
-- already belongs to an account. The code itself is never queued.
--
-- Phone rows share private.notification_outbox with email, distinguished by
-- channel. Email rows and their 10-minute grace stay as they are. Phone rows
-- are due immediately. A school that turned sign-off reminders off still
-- queues neither. The sender skips a phone row when the type is off or the
-- FCM secret is missing; that skip is not a failure.

alter table private.notification_outbox
  add column channel text not null default 'email';

alter table private.notification_outbox
  add constraint notification_outbox_channel_check
  check (channel in ('email', 'phone'));

do $$
declare
  r record;
begin
  for r in
    select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
     where nsp.nspname = 'private'
       and rel.relname = 'notification_outbox'
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%kind%'
       and pg_get_constraintdef(con.oid) not ilike '%status%'
  loop
    execute format('alter table private.notification_outbox drop constraint %I', r.conname);
  end loop;
end $$;

alter table private.notification_outbox
  add constraint notification_outbox_kind_check
  check (kind in (
    'drive_pending',
    'family_invite',
    'family_linked',
    'drive_signed',
    'drive_rejected'
  ));

create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  drive_pending boolean not null default true,
  drive_result boolean not null default true,
  family_invite boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.notification_preferences is
  'Which phone notices this account wants. No row means all three are on.';

create trigger notification_preferences_touch_updated_at
  before update on public.notification_preferences
  for each row execute function private.touch_updated_at();

alter table public.notification_preferences enable row level security;
alter table public.notification_preferences force row level security;

revoke all on table public.notification_preferences from public, anon, authenticated;

create policy notification_preferences_select
  on public.notification_preferences for select to authenticated
  using (user_id = ( SELECT auth.uid() AS uid));

create policy notification_preferences_insert
  on public.notification_preferences for insert to authenticated
  with check (user_id = ( SELECT auth.uid() AS uid));

create policy notification_preferences_update
  on public.notification_preferences for update to authenticated
  using (user_id = ( SELECT auth.uid() AS uid))
  with check (user_id = ( SELECT auth.uid() AS uid));

grant select, insert, update on table public.notification_preferences to authenticated;
grant select, insert, update, delete on table public.notification_preferences to service_role;

-- True when this account still wants that phone type. No row means yes.
create or replace function private.phone_allowed(p_user uuid, p_pref text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_user is null then false
    else coalesce((
      select case p_pref
        when 'drive_pending' then n.drive_pending
        when 'drive_result' then n.drive_result
        when 'family_invite' then n.family_invite
        else false
      end
        from public.notification_preferences n
       where n.user_id = p_user
    ), true)
  end;
$$;

revoke all on function private.phone_allowed(uuid, text) from public, anon, authenticated;

create or replace function private.enqueue_phone(
  p_key text,
  p_kind text,
  p_user uuid,
  p_payload jsonb,
  p_pref text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or not private.phone_allowed(p_user, p_pref) then
    return;
  end if;
  insert into private.notification_outbox (
    idempotency_key, kind, channel, to_user_id, payload, next_attempt_at
  ) values (
    p_key, p_kind, 'phone', p_user, coalesce(p_payload, '{}'::jsonb), now()
  )
  on conflict (idempotency_key) do nothing;
end;
$$;

revoke all on function private.enqueue_phone(text, text, uuid, jsonb, text) from public, anon, authenticated;

-- Email rows stay on the 10-minute grace. Phone rows are due now, and only
-- for family members who still want this type.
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
    insert into private.notification_outbox (idempotency_key, kind, channel, to_user_id, payload, next_attempt_at)
    select 'drive_pending:' || new.id || ':' || f.user_id, 'drive_pending', 'email', f.user_id,
           jsonb_build_object('drive_id', new.id, 'student_id', new.student_id,
                              'minutes', new.duration_minutes, 'night_minutes', new.night_minutes,
                              'local_date', new.local_date),
           now() + interval '10 minutes'
      from public.family_links f
      join public.profiles p on p.id = f.user_id and p.notify_email
     where f.student_id = new.student_id and f.status = 'active' and f.can_sign
    on conflict (idempotency_key) do nothing;

    insert into private.notification_outbox (idempotency_key, kind, channel, to_user_id, payload, next_attempt_at)
    select 'drive_pending:phone:' || new.id || ':' || f.user_id, 'drive_pending', 'phone', f.user_id,
           jsonb_build_object('drive_id', new.id, 'student_id', new.student_id,
                              'minutes', new.duration_minutes, 'night_minutes', new.night_minutes,
                              'local_date', new.local_date, 'route', 'drive'),
           now()
      from public.family_links f
     where f.student_id = new.student_id and f.status = 'active' and f.can_sign
       and private.phone_allowed(f.user_id, 'drive_pending')
    on conflict (idempotency_key) do nothing;
  end if;
  return null;
end;
$$;

revoke all on function private.notify_drive_pending() from public, anon, authenticated;

-- The desk reminder still returns how many emails it queued. Phone rows are
-- extra and use their own key so they do not change that count.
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

  -- The once-a-day lock stays on the email key. Phone rows use another key
  -- and do not start or reset that wait.
  if exists (
    select 1
      from private.notification_outbox o
     where o.kind = 'drive_pending'
       and o.created_at > now() - interval '24 hours'
       and o.idempotency_key like 'drive_pending:manual:' || p_drive_id::text || ':%'
  ) then
    raise exception 'A reminder was already sent for this drive. Wait 24 hours, then try again.'
      using errcode = '54000';
  end if;

  v_stamp := to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISSMS');

  insert into private.notification_outbox (idempotency_key, kind, channel, to_user_id, payload, next_attempt_at)
  select 'drive_pending:manual:' || p_drive_id::text || ':' || f.user_id::text || ':' || v_stamp,
         'drive_pending',
         'email',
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

  insert into private.notification_outbox (idempotency_key, kind, channel, to_user_id, payload, next_attempt_at)
  select 'drive_pending:manual:phone:' || p_drive_id::text || ':' || f.user_id::text || ':' || v_stamp,
         'drive_pending',
         'phone',
         f.user_id,
         jsonb_build_object(
           'drive_id', v_drive.id,
           'student_id', v_drive.student_id,
           'minutes', v_drive.duration_minutes,
           'night_minutes', v_drive.night_minutes,
           'local_date', v_drive.local_date,
           'route', 'drive'
         ),
         now()
    from public.family_links f
   where f.student_id = v_drive.student_id
     and f.status = 'active'
     and f.can_sign
     and private.phone_allowed(f.user_id, 'drive_pending')
  on conflict (idempotency_key) do nothing;

  return v_count;
end;
$$;

revoke all on function public.remind_family(uuid) from public, anon;
grant execute on function public.remind_family(uuid) to authenticated;

-- The student hears that someone else signed. Signing on your own phone
-- does not notify you.
create or replace function private.notify_drive_signed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  select s.user_id into v_student
    from public.students s
   where s.id = new.student_id;
  if v_student is not null and v_student is distinct from new.signer_user_id then
    perform private.enqueue_phone(
      'drive_signed:phone:' || new.drive_id::text || ':' || v_student::text,
      'drive_signed',
      v_student,
      jsonb_build_object(
        'drive_id', new.drive_id,
        'student_id', new.student_id,
        'method', new.method,
        'route', 'drive'
      ),
      'drive_result'
    );
  end if;
  return null;
end;
$$;

revoke all on function private.notify_drive_signed() from public, anon, authenticated;

drop trigger if exists drive_signoffs_notify_phone on public.drive_signoffs;
create trigger drive_signoffs_notify_phone
  after insert on public.drive_signoffs
  for each row execute function private.notify_drive_signed();

create or replace function private.notify_drive_rejected()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  if new.status = 'rejected' and old.status is distinct from 'rejected' then
    select s.user_id into v_student
      from public.students s
     where s.id = new.student_id;
    perform private.enqueue_phone(
      'drive_rejected:phone:' || new.id::text || ':' || coalesce(v_student::text, 'none'),
      'drive_rejected',
      v_student,
      jsonb_build_object(
        'drive_id', new.id,
        'student_id', new.student_id,
        'reason', nullif(btrim(coalesce(new.reject_reason, '')), ''),
        'route', 'drive'
      ),
      'drive_result'
    );
  end if;
  return null;
end;
$$;

revoke all on function private.notify_drive_rejected() from public, anon, authenticated;

drop trigger if exists drives_notify_rejected on public.drives;
create trigger drives_notify_rejected
  after update of status on public.drives
  for each row execute function private.notify_drive_rejected();

-- An invite emails the code from the edge function. The phone row only
-- exists when that email already has an account, and it never stores the code.
create or replace function private.notify_family_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if new.sent_to_email is null or btrim(new.sent_to_email) = '' then
    return null;
  end if;
  select u.id into v_user
    from auth.users u
   where lower(u.email) = lower(new.sent_to_email)
   limit 1;
  if v_user is not null and v_user is distinct from new.created_by then
    perform private.enqueue_phone(
      'family_invite:phone:' || new.id::text || ':' || v_user::text,
      'family_invite',
      v_user,
      jsonb_build_object(
        'invite_id', new.id,
        'student_id', new.student_id,
        'route', 'invite'
      ),
      'family_invite'
    );
  end if;
  return null;
end;
$$;

revoke all on function private.notify_family_invite() from public, anon, authenticated;

drop trigger if exists family_invites_notify_phone on public.family_invites;
create trigger family_invites_notify_phone
  after insert on public.family_invites
  for each row execute function private.notify_family_invite();

create or replace function public.register_device_token(p_platform text, p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_token text := btrim(coalesce(p_token, ''));
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_platform is distinct from 'ios' and p_platform is distinct from 'android' then
    raise exception 'Platform must be ios or android.' using errcode = '22023';
  end if;
  if char_length(v_token) < 8 or char_length(v_token) > 4096 then
    raise exception 'Device token is not valid.' using errcode = '22023';
  end if;
  insert into public.device_push_tokens (user_id, platform, token)
  values ((select auth.uid()), p_platform, v_token)
  on conflict (user_id, platform, token) do update
    set updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.register_device_token(text, text) from public, anon;
grant execute on function public.register_device_token(text, text) to authenticated;

create or replace function public.unregister_device_token(p_platform text, p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  delete from public.device_push_tokens
   where user_id = (select auth.uid())
     and platform = p_platform
     and token = p_token;
end;
$$;

revoke all on function public.unregister_device_token(text, text) from public, anon;
grant execute on function public.unregister_device_token(text, text) to authenticated;

create or replace function public.my_notification_preferences()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_row public.notification_preferences%rowtype;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  select * into v_row
    from public.notification_preferences
   where user_id = v_user;
  return jsonb_build_object(
    'drive_pending', coalesce(v_row.drive_pending, true),
    'drive_result', coalesce(v_row.drive_result, true),
    'family_invite', coalesce(v_row.family_invite, true)
  );
end;
$$;

revoke all on function public.my_notification_preferences() from public, anon;
grant execute on function public.my_notification_preferences() to authenticated;

create or replace function public.set_notification_preferences(p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_row public.notification_preferences%rowtype;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'Notification settings must be an object.' using errcode = '22023';
  end if;
  if p_settings - 'drive_pending' - 'drive_result' - 'family_invite' <> '{}'::jsonb then
    raise exception 'Unknown notification setting.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_each(p_settings) e
     where jsonb_typeof(e.value) <> 'boolean'
  ) then
    raise exception 'Each notification setting must be on or off.' using errcode = '22023';
  end if;

  insert into public.notification_preferences (user_id)
  values (v_user)
  on conflict (user_id) do nothing;

  update public.notification_preferences
     set drive_pending = case
           when p_settings ? 'drive_pending' then (p_settings ->> 'drive_pending')::boolean
           else drive_pending
         end,
         drive_result = case
           when p_settings ? 'drive_result' then (p_settings ->> 'drive_result')::boolean
           else drive_result
         end,
         family_invite = case
           when p_settings ? 'family_invite' then (p_settings ->> 'family_invite')::boolean
           else family_invite
         end
   where user_id = v_user
  returning * into v_row;

  return jsonb_build_object(
    'drive_pending', v_row.drive_pending,
    'drive_result', v_row.drive_result,
    'family_invite', v_row.family_invite
  );
end;
$$;

revoke all on function public.set_notification_preferences(jsonb) from public, anon;
grant execute on function public.set_notification_preferences(jsonb) to authenticated;

-- Worker helpers. Return type of svc_claim_notifications gains channel and
-- to_user_id, so the old function is dropped first. p_skip marks a phone row
-- skipped (missing secret, type off, or no device) without a retry.
drop function if exists public.svc_claim_notifications(int);

create function public.svc_claim_notifications(p_limit int default 50)
returns table (
  id uuid,
  kind text,
  channel text,
  to_user_id uuid,
  to_email text,
  payload jsonb,
  attempts int,
  idempotency_key text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.notification_outbox o set status = 'skipped'
   where o.kind = 'drive_pending' and o.status = 'queued'
     and exists (
       select 1 from public.drives d
        where d.id = (o.payload ->> 'drive_id')::uuid
          and d.status <> 'pending'
     );

  return query
  with due as (
    select o.id from private.notification_outbox o
     where o.status in ('queued', 'failed') and o.next_attempt_at <= now()
     order by o.next_attempt_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
     for update skip locked
  ), upd as (
    update private.notification_outbox o set status = 'sending', attempts = o.attempts + 1
      from due where o.id = due.id
    returning o.*
  )
  select u.id, u.kind, u.channel, u.to_user_id,
         case
           when u.channel = 'phone' then u.to_email
           else coalesce(u.to_email, (select au.email::text from auth.users au where au.id = u.to_user_id))
         end,
         u.payload || jsonb_build_object(
           'student_first_name', (select s.first_name from public.students s where s.id = (u.payload ->> 'student_id')::uuid),
           'school_name', (select sc.name from public.students s join public.schools sc on sc.id = s.school_id
                            where s.id = (u.payload ->> 'student_id')::uuid)),
         u.attempts, u.idempotency_key
    from upd u;
end;
$$;

drop function if exists public.svc_finish_notification(uuid, boolean, text);

create function public.svc_finish_notification(
  p_id uuid,
  p_ok boolean,
  p_error text default null,
  p_skip boolean default false
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.notification_outbox
     set status = case
           when p_skip then 'skipped'
           when p_ok then 'sent'
           when attempts >= 6 then 'dead'
           else 'failed'
         end,
         sent_at = case when p_ok and not p_skip then now() end,
         last_error = case when p_ok or p_skip then null else left(p_error, 1000) end,
         next_attempt_at = case
           when p_ok or p_skip then next_attempt_at
           else now() + make_interval(mins => power(2, least(attempts, 8))::int)
         end
   where id = p_id;
$$;

-- Tokens for one account, and only while that phone type is still on.
-- An empty result is how the sender stops a type that was turned off
-- after the row was queued.
create or replace function public.svc_phone_tokens(p_user uuid, p_pref text)
returns table (token text, platform text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.token, t.platform
    from public.device_push_tokens t
   where t.user_id = p_user
     and t.platform in ('ios', 'android')
     and private.phone_allowed(p_user, p_pref);
$$;

revoke all on function public.svc_claim_notifications(int) from public, anon, authenticated;
revoke all on function public.svc_finish_notification(uuid, boolean, text, boolean) from public, anon, authenticated;
revoke all on function public.svc_phone_tokens(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_claim_notifications(int) to service_role;
grant execute on function public.svc_finish_notification(uuid, boolean, text, boolean) to service_role;
grant execute on function public.svc_phone_tokens(uuid, text) to service_role;

select column_name
  from information_schema.columns
 where table_schema = 'public' and table_name = 'notification_preferences'
 order by ordinal_position;

select p.proname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in (
     'register_device_token',
     'unregister_device_token',
     'my_notification_preferences',
     'set_notification_preferences',
     'svc_phone_tokens',
     'svc_claim_notifications',
     'svc_finish_notification'
   )
 order by p.proname;

select conname
  from pg_constraint
 where conrelid = 'private.notification_outbox'::regclass
   and contype = 'c'
 order by conname;

rollback;
