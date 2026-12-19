-- Dry run: desk search (20261219214755_desk_search.sql)
-- Run against the local database after the earlier migrations, inside this transaction.
-- It rolls back. Nothing is kept.
--
-- Creates: extension pg_trgm in the extensions schema, six GIN trigram indexes,
--   private.desk_like_pattern(text), public.desk_search(uuid, text, int).
-- Drops: nothing.
-- Replaces: those two functions if this file is applied twice (create or replace).
-- Grants: execute to authenticated only. Execute is revoked from public and anon.
-- desk_search is security invoker, so each source table's RLS still applies.

begin;

-- Desk search (A13, B06).
--
-- pg_trgm lives in the extensions schema. GIN trigram indexes cover the strings
-- the desk types: student name, parent email, join code, staff name, car name,
-- and plate.
--
-- public.desk_search is security invoker, so each table's RLS still applies.
-- A caller who is not a member of p_school_id gets nothing (a parent is not a
-- member). An instructor's student rows are only the students RLS already
-- shows them. Staff and cars follow their own select policies.
--
-- Fewer than 2 characters returns no rows. % and _ in the query are escaped,
-- so a typed wildcard is not a match-everything pattern.

create extension if not exists pg_trgm with schema extensions;

create index if not exists students_name_trgm_idx
  on public.students using gin ((lower(first_name || ' ' || last_name)) extensions.gin_trgm_ops);

create index if not exists students_join_code_trgm_idx
  on public.students using gin ((lower(join_code)) extensions.gin_trgm_ops);

create index if not exists student_contacts_email_trgm_idx
  on public.student_contacts using gin ((lower(email)) extensions.gin_trgm_ops);

create index if not exists profiles_full_name_trgm_idx
  on public.profiles using gin ((lower(full_name)) extensions.gin_trgm_ops);

create index if not exists cars_name_trgm_idx
  on public.cars using gin ((lower(name)) extensions.gin_trgm_ops);

create index if not exists cars_plate_trgm_idx
  on public.cars using gin ((lower(plate)) extensions.gin_trgm_ops);

-- Contains-pattern for ILIKE ... ESCAPE '\'. Backslash first, then % and _.
create or replace function private.desk_like_pattern(p_q text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select '%'
    || replace(
         replace(
           replace(lower(btrim(coalesce(p_q, ''))), E'\\', E'\\\\'),
           '%',
           E'\\%'
         ),
         '_',
         E'\\_'
       )
    || '%';
$$;

create or replace function public.desk_search(
  p_school_id uuid,
  p_q text,
  p_limit int default 20
)
returns table (
  kind text,
  id uuid,
  title text,
  subtitle text,
  score numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  -- Each text lookup is its own materialized read. On a one-page seed a
  -- school_id index is cheaper than a trigram index, so the school filter
  -- stays outside the lookup. RLS still applies inside it.
  with named as materialized (
    select
      s.id,
      s.school_id,
      btrim(s.first_name || ' ' || s.last_name) as title,
      s.join_code as subtitle,
      extensions.word_similarity(
        lower(btrim(coalesce(p_q, ''))),
        lower(s.first_name || ' ' || s.last_name)
      )::numeric as score
    from public.students s
    where char_length(btrim(coalesce(p_q, ''))) >= 2
      and lower(s.first_name || ' ' || s.last_name)
          ilike private.desk_like_pattern(p_q) escape '\'
  ),
  coded as materialized (
    select
      s.id,
      s.school_id,
      btrim(s.first_name || ' ' || s.last_name) as title,
      s.join_code as subtitle,
      extensions.word_similarity(
        lower(btrim(coalesce(p_q, ''))),
        lower(s.join_code)
      )::numeric as score
    from public.students s
    where char_length(btrim(coalesce(p_q, ''))) >= 2
      and lower(s.join_code) ilike private.desk_like_pattern(p_q) escape '\'
  ),
  mailed as materialized (
    select
      sc.student_id,
      sc.school_id,
      sc.email as subtitle,
      extensions.word_similarity(
        lower(btrim(coalesce(p_q, ''))),
        lower(sc.email)
      )::numeric as score
    from public.student_contacts sc
    where char_length(btrim(coalesce(p_q, ''))) >= 2
      and lower(sc.email) ilike private.desk_like_pattern(p_q) escape '\'
  ),
  named_staff as materialized (
    select
      p.id as user_id,
      btrim(p.full_name) as title,
      extensions.word_similarity(
        lower(btrim(coalesce(p_q, ''))),
        lower(p.full_name)
      )::numeric as score
    from public.profiles p
    where char_length(btrim(coalesce(p_q, ''))) >= 2
      and btrim(p.full_name) <> ''
      and lower(p.full_name) ilike private.desk_like_pattern(p_q) escape '\'
  ),
  named_cars as materialized (
    select
      c.id,
      c.school_id,
      btrim(c.name) as title,
      c.plate as subtitle,
      greatest(
        extensions.word_similarity(lower(btrim(coalesce(p_q, ''))), lower(c.name)),
        extensions.word_similarity(lower(btrim(coalesce(p_q, ''))), lower(c.plate))
      )::numeric as score
    from public.cars c
    where char_length(btrim(coalesce(p_q, ''))) >= 2
      and (
        lower(c.name) ilike private.desk_like_pattern(p_q) escape '\'
        or lower(c.plate) ilike private.desk_like_pattern(p_q) escape '\'
      )
  )
  select one.kind, one.id, one.title, one.subtitle, one.score
    from (
      select distinct on (hit.kind, hit.id)
        hit.kind, hit.id, hit.title, hit.subtitle, hit.score
      from (
        select 'student'::text as kind, n.id, n.title, n.subtitle, n.score
          from named n
         where n.school_id = p_school_id
        union all
        select 'student'::text, n.id, n.title, n.subtitle, n.score
          from coded n
         where n.school_id = p_school_id
        union all
        select
          'student'::text,
          s.id,
          btrim(s.first_name || ' ' || s.last_name),
          n.subtitle,
          n.score
          from mailed n
          join public.students s
            on s.id = n.student_id
           and s.school_id = p_school_id
         where n.school_id = p_school_id
        union all
        select 'staff'::text, m.user_id, n.title, m.role, n.score
          from named_staff n
          join public.school_members m
            on m.user_id = n.user_id
           and m.school_id = p_school_id
        union all
        select 'car'::text, n.id, n.title, n.subtitle, n.score
          from named_cars n
         where n.school_id = p_school_id
      ) hit
      order by hit.kind, hit.id, hit.score desc
    ) one
   where p_school_id in (select private.user_school_ids())
   order by one.score desc, one.kind, one.title, one.id
   limit least(greatest(coalesce(p_limit, 20), 0), 100);
$$;

revoke all on function private.desk_like_pattern(text) from public, anon;
revoke all on function public.desk_search(uuid, text, int) from public, anon;
grant execute on function private.desk_like_pattern(text) to authenticated;
grant execute on function public.desk_search(uuid, text, int) to authenticated;

-- Catalog: extension, indexes, invoker, grants.
select e.extname, n.nspname as schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
 where e.extname = 'pg_trgm';

select indexname
  from pg_indexes
 where indexname in (
   'students_name_trgm_idx',
   'students_join_code_trgm_idx',
   'student_contacts_email_trgm_idx',
   'profiles_full_name_trgm_idx',
   'cars_name_trgm_idx',
   'cars_plate_trgm_idx'
 )
 order by indexname;

select p.prosecdef, p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'desk_search';

select has_function_privilege('anon', 'public.desk_search(uuid, text, integer)', 'execute') as anon_exec,
       has_function_privilege('authenticated', 'public.desk_search(uuid, text, integer)', 'execute') as auth_exec;

rollback;
