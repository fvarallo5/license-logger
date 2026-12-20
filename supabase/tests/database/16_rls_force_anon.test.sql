-- Public tables must force row level security, and anon policies stay on an allow-list.
-- The allow-list is empty. A signed-out policy has to be named here or this test fails.
begin;
\ir 00_helpers.psql
select no_plan();

-- (tablename, policyname) pairs that may apply to anon, or to public (which includes anon).
-- Leave this empty unless Frank accepts a signed-out read.
with allow_list(tablename, policyname) as (
  select null::name, null::name where false
)
select is(
  (
    select coalesce(string_agg(format('%s.%s', p.tablename, p.policyname), ', ' order by p.tablename, p.policyname), '')
    from pg_policies p
    where p.schemaname = 'public'
      and p.roles && array['anon', 'public']::name[]
      and not exists (
        select 1 from allow_list a
        where a.tablename = p.tablename and a.policyname = p.policyname
      )
  ),
  '',
  'no public table has an anon or public policy outside the allow-list');

select is(
  (
    select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relforcerowsecurity
  ),
  '',
  'every public table forces row level security');

select * from finish();
rollback;
