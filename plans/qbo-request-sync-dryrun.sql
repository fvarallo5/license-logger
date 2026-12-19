-- Dry run: QuickBooks sync now (20261219230000_qbo_request_sync.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.qbo_connections.manual_sync_requested_at,
--   private.qbo_plain_error(text), public.qbo_request_sync(uuid).
-- Replaces: public.qbo_sync_status(uuid), dropped and recreated so it can
--   return pending plus the last success time and a plain-words last error.
-- Drops: nothing else.
-- Grants: execute on the two public functions to authenticated only.
--   Execute is revoked from public and anon. private.qbo_plain_error is
--   revoked from public, anon and authenticated.

begin;

-- QuickBooks "Sync now" (A07, B07) and a readable sync card (A07).
--
-- The desk calls public.qbo_request_sync. It never calls the qbo-sync edge
-- function, which stays cron-only.
--
-- A manager (owner or admin) of that school can ask once every 5 minutes.
-- The call marks open pushes due now and queues a pull for every QuickBooks
-- customer, invoice and payment id this school already has. The cron worker
-- already understands those jobs. It has no separate "query the whole company"
-- job, so this is the pull-all it can run.
--
-- qbo_sync_status keeps the columns the desk already reads and adds pending:
-- jobs still queued, running, or waiting to retry. last_error is rewritten
-- into a sentence. last_sync_at is the last successful sync.

alter table public.qbo_connections
  add column if not exists manual_sync_requested_at timestamptz;

comment on column public.qbo_connections.manual_sync_requested_at is
  'When a manager last asked for a sync. The next request for that school waits 5 minutes.';

-- Turn a worker or token error into a sentence. Codes and JSON stay in the job row.
create or replace function private.qbo_plain_error(p_error text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_error is null or btrim(p_error) = '' then null
    when p_error ~* 'not connected|needs reconnect|needs_reauth|reauth' then
      'QuickBooks needs to be connected again before the next sync.'
    when p_error ~* 'customer is not in quickbooks' then
      'A record is waiting for its customer to sync to QuickBooks first.'
    when p_error ~* 'deferred \(time budget\)' then
      'The last sync ran out of time and will continue on the next pass.'
    when p_error ~* 'apply failed' then
      'QuickBooks sent a change LicenseLogger could not save. It will try again.'
    when p_error ~ '\{' or p_error ~* 'fault|sqlstate|PGRST|HTTP [0-9]|QuickBooks [0-9]' then
      'QuickBooks could not finish the last sync. It will try again.'
    else left(btrim(p_error), 240)
  end;
$$;

revoke all on function private.qbo_plain_error(text) from public, anon, authenticated;

create or replace function public.qbo_request_sync(p_school_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last timestamptz;
  v_status text;
  v_count integer;
begin
  if not private.is_school_manager(p_school_id) then
    raise exception 'Only an owner or admin can sync QuickBooks' using errcode = '42501';
  end if;

  select c.manual_sync_requested_at, c.status
    into v_last, v_status
    from public.qbo_connections c
   where c.school_id = p_school_id
   for update;

  if v_status is distinct from 'connected' then
    raise exception 'Connect QuickBooks before requesting a sync.' using errcode = 'P0002';
  end if;

  if v_last is not null and v_last > now() - interval '5 minutes' then
    raise exception 'A sync was already requested for this school. Wait 5 minutes, then try again.'
      using errcode = '54000';
  end if;

  -- Open pushes (including ones backing off) become due for the cron worker.
  update private.qbo_sync_jobs j
     set next_attempt_at = now(),
         updated_at = now()
   where j.school_id = p_school_id
     and j.direction = 'push'
     and j.status in ('queued', 'failed');

  -- A pending row with no open job yet still needs a push.
  perform private.qbo_enqueue_push(p_school_id, 'customer', c.id)
     from public.billing_customers c
    where c.school_id = p_school_id
      and c.sync_status = 'pending';

  perform private.qbo_enqueue_push(p_school_id, 'invoice', i.id)
     from public.invoices i
    where i.school_id = p_school_id
      and i.sync_status = 'pending';

  perform private.qbo_enqueue_push(p_school_id, 'payment', p.id)
     from public.payments p
    where p.school_id = p_school_id
      and p.sync_status = 'pending';

  -- Pull every QuickBooks id we already mirror. Done rows stay done; an open
  -- pull is brought forward. A running pull is left alone.
  insert into private.qbo_sync_jobs (school_id, direction, entity, qbo_id)
  select p_school_id, 'pull', x.entity, x.qbo_id
    from (
      select 'customer'::text as entity, c.qbo_customer_id as qbo_id
        from public.billing_customers c
       where c.school_id = p_school_id
         and c.qbo_customer_id is not null
      union all
      select 'invoice'::text, i.qbo_invoice_id
        from public.invoices i
       where i.school_id = p_school_id
         and i.qbo_invoice_id is not null
      union all
      select 'payment'::text, p.qbo_payment_id
        from public.payments p
       where p.school_id = p_school_id
         and p.qbo_payment_id is not null
    ) x
  on conflict (school_id, entity, qbo_id)
    where direction = 'pull' and status in ('queued', 'running', 'failed')
  do update set
    next_attempt_at = case
      when private.qbo_sync_jobs.status = 'running' then private.qbo_sync_jobs.next_attempt_at
      else now()
    end,
    updated_at = now();

  update public.qbo_connections
     set manual_sync_requested_at = now()
   where school_id = p_school_id;

  select count(*)::integer
    into v_count
    from private.qbo_sync_jobs j
   where j.school_id = p_school_id
     and j.status in ('queued', 'failed')
     and j.next_attempt_at <= now();

  return v_count;
end;
$$;

revoke all on function public.qbo_request_sync(uuid) from public, anon;
grant execute on function public.qbo_request_sync(uuid) to authenticated;

-- New column pending, so the previous return type has to be dropped first.
drop function if exists public.qbo_sync_status(uuid);

create function public.qbo_sync_status(p_school_id uuid)
returns table (
  status text,
  company_name text,
  last_sync_at timestamptz,
  last_error text,
  queued int,
  failed int,
  dead int,
  refresh_expires_at timestamptz,
  pending int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job_error text;
  v_job_at timestamptz;
begin
  if p_school_id not in (select private.pay_school_ids()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select j.last_error, j.updated_at
    into v_job_error, v_job_at
    from private.qbo_sync_jobs j
   where j.school_id = p_school_id
     and j.status in ('failed', 'dead')
     and j.last_error is not null
   order by j.updated_at desc
   limit 1;

  return query
    select c.status,
           c.company_name,
           coalesce(
             c.last_sync_at,
             (select max(done.updated_at)
                from private.qbo_sync_jobs done
               where done.school_id = p_school_id
                 and done.status = 'done')
           ),
           private.qbo_plain_error(
             case
               when c.status = 'needs_reauth' and c.last_error is not null then c.last_error
               when v_job_at is not null
                    and (c.last_error is null or v_job_at >= coalesce(c.last_sync_at, '-infinity'::timestamptz))
                 then v_job_error
               else coalesce(c.last_error, v_job_error)
             end
           ),
           (select count(*)::int
              from private.qbo_sync_jobs j
             where j.school_id = p_school_id
               and j.status = 'queued'),
           (select count(*)::int
              from private.qbo_sync_jobs j
             where j.school_id = p_school_id
               and j.status = 'failed'),
           (select count(*)::int
              from private.qbo_sync_jobs j
             where j.school_id = p_school_id
               and j.status = 'dead'),
           c.refresh_expires_at,
           (select count(*)::int
              from private.qbo_sync_jobs j
             where j.school_id = p_school_id
               and j.status in ('queued', 'running', 'failed'))
      from public.qbo_connections c
     where c.school_id = p_school_id;
end;
$$;

revoke all on function public.qbo_sync_status(uuid) from public, anon;
grant execute on function public.qbo_sync_status(uuid) to authenticated;

-- Catalog: column, definer, search_path, grants, status columns.
select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'qbo_connections'
   and column_name = 'manual_sync_requested_at';

select n.nspname, p.proname, p.prosecdef, p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (
   ('public', 'qbo_request_sync'),
   ('public', 'qbo_sync_status'),
   ('private', 'qbo_plain_error')
 )
 order by 1, 2;

select pg_get_function_identity_arguments(p.oid) as args,
       pg_get_function_result(p.oid) as result
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('qbo_request_sync', 'qbo_sync_status')
 order by p.proname;

select has_function_privilege('anon', 'public.qbo_request_sync(uuid)', 'execute') as anon_request,
       has_function_privilege('authenticated', 'public.qbo_request_sync(uuid)', 'execute') as auth_request,
       has_function_privilege('anon', 'public.qbo_sync_status(uuid)', 'execute') as anon_status,
       has_function_privilege('authenticated', 'public.qbo_sync_status(uuid)', 'execute') as auth_status,
       has_function_privilege('authenticated', 'private.qbo_plain_error(text)', 'execute') as auth_plain;

rollback;
