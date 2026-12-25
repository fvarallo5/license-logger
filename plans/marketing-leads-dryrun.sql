-- Dry run: marketing leads and the anonymous rate check (20261225180128_marketing_leads.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: public.marketing_leads,
--   private.marketing_lead_attempts,
--   public.marketing_lead_rate_check(text, text, integer, interval).
-- Drops: nothing.
-- Grants: select, insert, update, delete on public.marketing_leads to service_role.
--   Execute on marketing_lead_rate_check to service_role only.
--   All other privileges on both tables, and execute for public, anon, and
--   authenticated, are revoked. Neither table has a policy.

begin;

-- Marketing form leads (B16). Additive only.
--
-- public.marketing_leads stores demo requests and waitlist sign-ups. The
-- marketing-leads Edge Function writes it with the service role. anon and
-- authenticated have no grants and no policies, so the Data API cannot read
-- or write it. service_role bypasses RLS.
--
-- private.marketing_lead_attempts counts recent posts per hashed IP and site.
-- The raw IP is never stored. public.marketing_lead_rate_check is the only
-- door, and only service_role may call it.
--
-- AGENTS.md asks for one policy per action and created_at on every table.
-- This table has no policies on purpose: a policy is what would open it.
-- The attempts log uses `at` instead of created_at because each row is one
-- timestamped try, not an editable record.

create table public.marketing_leads (
  id uuid primary key default gen_random_uuid(),
  site text not null,
  kind text not null,
  email text not null,
  name text,
  organization text,
  region text,
  phone text,
  notes text,
  details jsonb not null default '{}'::jsonb,
  source_url text,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketing_leads_site_check check (
    char_length(site) between 1 and 40
    and site ~ '^[a-z0-9][a-z0-9_-]{0,39}$'
  ),
  constraint marketing_leads_kind_check check (
    char_length(kind) between 1 and 40
    and kind ~ '^[a-z0-9][a-z0-9_-]{0,39}$'
  ),
  constraint marketing_leads_email_check check (
    char_length(email) between 3 and 254
    and position('@' in email) > 0
  ),
  constraint marketing_leads_name_check check (name is null or char_length(name) <= 200),
  constraint marketing_leads_organization_check check (organization is null or char_length(organization) <= 200),
  constraint marketing_leads_region_check check (region is null or char_length(region) <= 200),
  constraint marketing_leads_phone_check check (phone is null or char_length(phone) <= 200),
  constraint marketing_leads_notes_check check (notes is null or char_length(notes) <= 2000),
  constraint marketing_leads_source_url_check check (source_url is null or char_length(source_url) <= 500)
);

create index marketing_leads_site_created_at_idx
  on public.marketing_leads (site, created_at desc);

create trigger marketing_leads_touch
  before update on public.marketing_leads
  for each row execute function private.touch_updated_at();

alter table public.marketing_leads enable row level security;
alter table public.marketing_leads force row level security;

revoke all on table public.marketing_leads from public, anon, authenticated;
grant select, insert, update, delete on table public.marketing_leads to service_role;

create table private.marketing_lead_attempts (
  ip_hash text not null,
  site text not null,
  at timestamptz not null default now(),
  constraint marketing_lead_attempts_ip_hash_check check (
    char_length(ip_hash) between 32 and 128
    and ip_hash ~ '^[0-9a-f]+$'
  ),
  constraint marketing_lead_attempts_site_check check (
    char_length(site) between 1 and 40
    and site ~ '^[a-z0-9][a-z0-9_-]{0,39}$'
  )
);

create index marketing_lead_attempts_ip_hash_at_idx
  on private.marketing_lead_attempts (ip_hash, at);

alter table private.marketing_lead_attempts enable row level security;
alter table private.marketing_lead_attempts force row level security;

revoke all on table private.marketing_lead_attempts from public, anon, authenticated;

-- Records one attempt, drops that key's rows older than the window, and
-- returns true when this attempt puts the key over p_limit.
-- The Edge Function calls it with 5 and 10 minutes. A key is ip hash + site.
create or replace function public.marketing_lead_rate_check(
  p_ip_hash text,
  p_site text,
  p_limit integer,
  p_window interval
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempts integer;
begin
  if p_ip_hash is null
     or char_length(p_ip_hash) < 32
     or char_length(p_ip_hash) > 128
     or p_ip_hash !~ '^[0-9a-f]+$'
  then
    raise exception 'invalid ip hash' using errcode = '22023';
  end if;

  if p_site is null
     or char_length(p_site) < 1
     or char_length(p_site) > 40
     or p_site !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
  then
    raise exception 'invalid site' using errcode = '22023';
  end if;

  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;

  if p_window is null or p_window <= interval '0 seconds' or p_window > interval '1 day' then
    raise exception 'invalid window' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_ip_hash || '|' || p_site, 0)
  );

  delete from private.marketing_lead_attempts
   where ip_hash = p_ip_hash
     and site = p_site
     and at < pg_catalog.now() - p_window;

  insert into private.marketing_lead_attempts (ip_hash, site)
  values (p_ip_hash, p_site);

  select count(*)::integer
    into attempts
    from private.marketing_lead_attempts
   where ip_hash = p_ip_hash
     and site = p_site
     and at >= pg_catalog.now() - p_window;

  return attempts > p_limit;
end;
$$;

revoke all on function public.marketing_lead_rate_check(text, text, integer, interval)
  from public, anon, authenticated;
grant execute on function public.marketing_lead_rate_check(text, text, integer, interval)
  to service_role;

-- Catalog after the migration, still inside the transaction.
select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls, c.relforcerowsecurity as forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname, c.relname) in (('public', 'marketing_leads'), ('private', 'marketing_lead_attempts'))
order by 1, 2;

select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_name in ('marketing_leads', 'marketing_lead_attempts')
order by 1, 2, 3, 4;

select p.proname,
  has_function_privilege('anon', p.oid, 'execute') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'execute') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'marketing_lead_rate_check';

select count(*) as marketing_leads_policies
from pg_policies
where schemaname = 'public' and tablename = 'marketing_leads';

rollback;
