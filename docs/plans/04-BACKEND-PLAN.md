# LicenseLogger Backend Plan (Grok Build Prompts)

Dec 17, 2026 · fixes the backend A and H findings in `01-AUDIT.md` and adds what the new desk
and family page need

## How to Run This Plan

Same loop as the frontend plan, and it can run alongside it.

1. Paste **one prompt per Grok session** with the Kickoff text on top.
2. Grok finishes with the **Review Print-Out** (end of `03-FRONTEND-PLAN.md`; the same form).
   Send it to Claude. Claude answers **Approved** or numbered fixes `B03.1, B03.2…`.
3. Type **merge** after Approved and green CI.
4. Nothing here touches live. Live changes happen later in the **Push Runbook** (end of this
   file), with Claude, after you type **push**.

**Local stack only** (your choice): every prompt uses `supabase start`, `supabase db reset`
and `supabase test db` on your Mac, and CI runs the same. Install Docker Desktop or OrbStack
once, then the Supabase CLI (`brew install supabase/tap/supabase`).

### Kickoff text (paste at the top of every session)

```text
You are building the LicenseLogger backend. Repo: fvarallo5/license-logger.
Read AGENTS.md at the repo root first; it wins over this prompt. Read docs/plans/01-AUDIT.md for
the findings referenced below. Work only on the prompt below, on its own branch from an
up-to-date main. Use only the local Supabase stack. Never link, push, dump or run SQL against the
live project nqfjudwncistygsmcgrq, never deploy, never merge. Every migration gets a
plans/<name>-dryrun.sql and pgTAP tests. When done, run every check in AGENTS.md §6, push your
branch, open a PR, and print the Review Print-Out from docs/plans/03-FRONTEND-PLAN.md, filled in,
as your final message and as the PR description.
```

## Build Order

| Wave | ID | Title | Risk | Waits for |
|---|---|---|---|---|
| A | B00 | CI, Hooks and Repo Cleanup | Low | — |
| A | B01 | Bring the Live-Only Schedule Backend Into the Repo | High | B00 + Frank's export |
| A | B02 | Live Parity Check | Medium | B01 |
| B | B03 | Account Context and Family Sign-In | High | B01 |
| B | B04 | Needs Attention RPC | Medium | B01 |
| B | B05 | Money in Whole Cents | High | B01 |
| B | B06 | Desk Search | Medium | B01 |
| B | B07 | QuickBooks Sync Now and CORS | High | B05 |
| B | B08 | Reminders and Scheduled Jobs | Medium | B01 |
| B | B09 | Maps, Geocoding and Security Cleanup | Medium | B00 |
| B | B10 | Full-Time Drive Credit, Mileage on the Log and Skills Trained | High | B01 |

B03 to B06 and B08 to B09 can run two at a time (each session owns its own local database).

---

## B00 CI, Hooks and Repo Cleanup · branch `grok/b00-ci`

Risk: Low
Goal: every PR proves the desk, database and functions work, and nobody can push to `main`.
Context: no `.github/` folder exists; `docs/github-ci.yml` is an unused copy (A05). The retired desk `web/` is still here (H02).
Build:
1. `AGENTS.md` at the repo root from `00-AGENTS.md` if F00 hasn't added it.
2. `.github/workflows/ci.yml` with three jobs on every PR and on `main`:
   - **web:** Node 22, `npm ci`, `npm run ci` in `apps/dashboard`.
   - **database:** `supabase/setup-cli`, `supabase start`, `supabase db reset`, `supabase test db`.
   - **functions:** `denoland/setup-deno`, `deno check` and `deno test` in `supabase/functions`.
3. `.github/pull_request_template.md` = the Review Print-Out.
4. `.githooks/pre-push` that refuses pushes to `main` and force pushes; README line: run `git config core.hooksPath .githooks` once per clone.
5. Delete `web/` and its `wrangler.jsonc`; delete `docs/github-ci.yml`; move phase docs (`docs/PHASE*.md`, `docs/ALL_PHASES.md`, `docs/DASHBOARD_AUDIT.md`, `docs/AUDIT_*.md`, `docs/BACKEND_*.md`) to `docs/archive/` with the "Superseded" note.
6. `scripts/test-local-no-docker.sh`: keep, but note at the top that CI is the source of truth.
Out of scope: fixing the seed (B01).
Acceptance checks:
- [ ] CI runs on the PR; web and functions jobs green. The database job is **expected to fail** on the seed (A03) and must show that error; B01 fixes it. Paste the failing line.
- [ ] Hook blocks `git push origin HEAD:main` locally (paste output)

## B01 Bring the Live-Only Schedule Backend Into the Repo · branch `grok/b01-schedule-parity`

Risk: High
Goal: a fresh local database from this repo behaves like live for scheduling: same functions, same access rules, working seed.
Context: `mark_lesson`, `book_lesson`, `add_block`, `add_slot_template`, `accept_reservation`, `decline_reservation` exist only on live; `lessons`, `reservations`, `slot_templates` have RLS on and no policies in the repo; `seed.sql:169` uses `starts_at` (A01 to A03).

**Frank does this first (5 minutes, read-only):** open Supabase → project `license-logger` → SQL Editor, paste the query below, run it, click "Download CSV", save it in the repo as `plans/live-export-2026-12/schedule.csv`. It only reads the catalog.

```sql
-- Read-only: copies the definitions of the schedule functions and the schedule tables' policies.
select 'function' as kind, p.proname as name, pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
  and p.proname in ('mark_lesson','book_lesson','add_block','add_slot_template','accept_reservation',
                    'decline_reservation','school_schedule','reassign_lesson','request_slot')
union all
select 'policy', c.relname || '.' || pol.polname,
  'create policy ' || quote_ident(pol.polname) || ' on public.' || quote_ident(c.relname)
  || ' as ' || case when pol.polpermissive then 'permissive' else 'restrictive' end
  || ' for ' || case pol.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update'
                                when 'd' then 'delete' else 'all' end
  || ' to ' || coalesce((select string_agg(quote_ident(rolname), ', ') from pg_roles where oid = any(pol.polroles)), 'public')
  || coalesce(' using (' || pg_get_expr(pol.polqual, pol.polrelid) || ')', '')
  || coalesce(' with check (' || pg_get_expr(pol.polwithcheck, pol.polrelid) || ')', '') || ';'
from pg_policy pol join pg_class c on c.oid = pol.polrelid
where c.relname in ('lessons','reservations','slot_templates')
union all
select 'grant', table_name || ':' || grantee, string_agg(privilege_type, ', ')
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('lessons','reservations','slot_templates')
group by table_name, grantee
union all
select 'column', table_name, string_agg(column_name || ' ' || data_type || case when is_nullable = 'NO' then ' not null' else '' end, ', ' order by ordinal_position)
from information_schema.columns
where table_schema = 'public' and table_name in ('lessons','reservations','slot_templates')
group by table_name
order by 1, 2;
```

Build (Grok):
1. Read `plans/live-export-2026-12/schedule.csv`. If it's missing, stop and print "Blocked: waiting for Frank's schedule export".
2. New migration `<ts>_schedule_parity.sql`: `create or replace` each exported function exactly as live has it (keep names, argument types and the `taught` status), then `revoke all ... from public, anon` and `grant execute ... to authenticated`; `drop policy if exists` + `create policy` for each exported policy with live's names; `alter table ... force row level security` on the three tables; any column the export shows that the repo's `20261020220000_scheduling.sql` lacks, added with `add column if not exists`; `updated_at` with `private.touch_updated_at()` on the three tables if live lacks it (note it as a change from live).
3. Fix `seed.sql` (`starts_at` → `start_at`, plus anything else `supabase db reset` reports) so the reset finishes.
4. pgTAP `09_schedule.test.sql`: role matrix (owner, admin, front desk, instructor, family, anon) for read, book, block, mark, reassign, accept, decline; cross-school checks both ways; instructor only marks their own lessons; double booking an instructor or car fails.
5. Regenerate `apps/dashboard/src/lib/database.types.ts`.
6. Update `docs/LIVE_MIGRATION_MAP.md`: this migration's objects already exist on live; on push it must be applied as a no-op check (see Push Runbook).
Acceptance checks:
- [ ] `supabase db reset && supabase test db` passes locally and in CI (paste counts)
- [ ] The dry-run shows every statement is `create or replace`, `if not exists`, or a policy drop-and-create with live's own text
- [ ] A diff table: function name, live definition md5, repo definition md5 (must match except noted changes)

## B02 Live Parity Check · branch `grok/b02-parity-check`

Risk: Medium
Goal: one command shows any difference between the repo and live, so drift like A01 never happens again.
Build:
1. `supabase/manual/parity_fingerprint.sql` (read-only): one row per function (schema, name, argument types, md5 of `pg_get_functiondef`), policy (table, name, md5 of command, roles and expressions), table column (name, type, nullability, default), index, trigger, and RLS flags for `public`, `private` and `storage` policies.
2. `scripts/parity.sh`: runs the fingerprint on the local stack and writes `plans/parity/local.csv`; compares with `plans/parity/live.csv` (Frank exports it from the SQL Editor, like B01) and prints added, missing and changed objects.
3. README section "Check live parity": the two steps, with the SQL Editor export described for Frank.
Acceptance checks:
- [ ] Running against two local databases (one with a hand-made change) reports exactly that change (test in CI)

## B03 Account Context and Family Sign-In · branch `grok/b03-account-context`

Risk: High
Goal: after sign-in the app knows whether a person is staff, family, a student or new, so parents never see "Set up your driving school" (A09).
Build:
1. `public.my_account_context()` returns one JSON object: `staff` (array of `{school_id, school_name, role, access}`), `family` (array of `{student_id, first_name, last_name, school_name, can_sign}` from `family_links`), `student` (own profile id or null), `account_type`. Security definer, `search_path = ''`, only the caller's own rows, `revoke` from `public, anon`.
2. Confirm `redeem_family_invite`, `sign_drive(..., 'family_account', ...)`, `pending_signoffs`, `request_slot` and `student_rule_progress` work for a family user with no school role (pgTAP). Fix any that assume a school membership.
3. `public.family_pending_drives(p_student_id uuid)` if `pending_signoffs` can't filter by student for a family user: pending practice drives the caller may sign, newest first, keyset paging.
4. Seed: one family user linked to one seeded student with two pending practice drives.
Acceptance checks:
- [ ] pgTAP: each kind of account gets exactly its own context; another family's students never appear; anon can't execute
- [ ] pgTAP: a family member with `can_sign = false` can't sign
- [ ] Dry-run file and regenerated types

## B04 Needs Attention RPC · branch `grok/b04-attention`

Risk: Medium
Goal: one read returns every "needs a person" row for Today and the bell (A11).
Build:
1. `public.attention_items(p_school_id uuid, p_limit int default 50)` returning `(kind text, entity text, entity_id uuid, args jsonb, happened_at timestamptz, severity text)`. Security invoker, so RLS limits each source. Kinds: `drive_waiting_school` (lesson drives pending), `drive_waiting_family` (practice drives pending more than 48 h), `request_new` (pending reservations), `lesson_unmarked` (ended more than 30 min ago, still booked), `lesson_no_car` (starts within 24 h, no car), `staff_license_expiring` (30 days), `car_due` (service, inspection, registration or insurance within 30 days or past), `invoice_overdue` (money roles only), `student_milestone` (within 2 h of a state total).
2. `public.attention_counts(p_school_id uuid)` returning counts per kind (for the badge and bell).
3. Instructors get only rows about their own lessons and students.
4. Seed rows that produce at least one of each kind.
Acceptance checks:
- [ ] pgTAP: an instructor gets only their rows; front desk without pay access gets no invoice rows; another school gets nothing; anon can't execute
- [ ] pgTAP: counts equal the row totals for each kind
- [ ] `explain` on the seeded data shows no sequential scan on `drives` or `lessons` (add indexes if it does)

## B05 Money in Whole Cents · branch `grok/b05-cents`

Risk: High
Goal: every amount is stored and calculated as whole cents (your choice), with no change to what users see (A06).
Build:
1. Migration A (expand): add `bigint` cents columns next to each money column: `students.balance_cents`, `package_catalog.price_cents`, `student_packages.price_cents` (if priced), `invoices.subtotal_cents`, `tax_cents`, `total_cents`, `balance_cents`, `invoice_lines.unit_price_cents`, `amount_cents`, `payments.amount_cents`, `school_members.hourly_rate_cents`, `instructor_pay_runs` amounts, and any other `numeric(…, 2)` money column found by grep. Backfill with `round(x * 100)::bigint`. Add matching check constraints (non-negative, `balance_cents <= total_cents`). A trigger keeps old and new columns in step during the switch, both directions.
2. Switch every RPC that reads or writes money (`record_invoice_payment`, `compute_instructor_pay`, `member_hourly_rate`, `assign_student_package`, `add_student`'s package, QuickBooks `svc_qbo_*` functions) to new `*_cents` arguments and return fields. Keep the old signatures as wrappers that convert, marked deprecated, so the current desk keeps working until F09.
3. `qbo-sync` and `qbo-webhook`: QuickBooks speaks dollars; convert only at that edge (`cents / 100` out, `Math.round(amount * 100)` in) with Deno tests for rounding (0.1 + 0.2, 19.99, 1234567.89).
4. Migration B (contract) is **written but not applied**: `plans/b05-contract-later.sql` drops the old dollar columns, wrappers and sync triggers. It runs only after F09 is merged and live has the expand migration.
5. Regenerate types.
Acceptance checks:
- [ ] pgTAP: totals and balances match before and after backfill on the seed; a payment of 12345 cents on a 55000-cent invoice leaves 42655
- [ ] pgTAP: no money column left as `numeric` without a `_cents` partner (query the catalog)
- [ ] Deno rounding tests pass
- [ ] The current desk still works on the local stack (paste Playwright or manual check)

## B06 Desk Search · branch `grok/b06-search`

Risk: Medium
Build:
1. Enable `pg_trgm` (extensions schema). GIN trigram indexes on student names, parent email, join code, staff names, car name and plate.
2. `public.desk_search(p_school_id uuid, p_q text, p_limit int default 20)` returning `(kind, id, title, subtitle, score)`; security invoker; ignores input under 2 characters; escapes `%` and `_`.
Acceptance checks:
- [ ] pgTAP: results only from the caller's school; instructor only their students; anon can't execute
- [ ] `explain` uses the trigram indexes on the seed

## B07 QuickBooks Sync Now and CORS · branch `grok/b07-qbo`

Risk: High
Waits for: B05
Goal: "Sync now" works for school managers, and desk calls to edge functions aren't blocked by the browser (A07, A08).
Build:
1. `public.qbo_request_sync(p_school_id uuid)`: managers only; enqueues a pull-all job (or marks pending pushes due now); rate-limited to once per 5 minutes per school; returns the queued count. The desk calls this RPC, never `qbo-sync`.
2. `_shared/http.ts`: when `LL_ALLOWED_ORIGINS` is unset, allow `https://app.licenselogger.com` and `http://localhost:5173`; never `*`. Deno tests for allowed, disallowed and preflight.
3. `qbo_sync_status` returns last success time, last error in plain words, and pending count.
4. Update `apps/dashboard/src/lib/api.ts` `qboSyncNow` to call the RPC (one-line change, so the desk works before F11).
Acceptance checks:
- [ ] pgTAP: instructor and front desk can't request a sync; a second call within 5 minutes is refused with a clear message
- [ ] Deno CORS tests pass

## B08 Reminders and Scheduled Jobs · branch `grok/b08-reminders`

Risk: Medium
Build:
1. `public.remind_family(p_drive_id uuid)`: desk roles; enqueues a `drive_pending` email to linked family members with `can_sign`; at most once per drive per 24 h.
2. Per-school notification settings: `schools.notify_settings jsonb` with defaults (sign-off reminders on, daily digest off) and `update_notify_settings` RPC for managers.
3. Review `supabase/manual/cron_schedules.sql`: every job uses Vault secrets, none has a secret inline; add a comment header with the exact order to run it during the Push Runbook.
Acceptance checks:
- [ ] pgTAP for both RPCs (roles, cross-school, rate limit)
- [ ] `grep` shows no secret values in `supabase/manual/`

## B09 Maps, Geocoding and Security Cleanup · branch `grok/b09-maps-security`

Risk: Medium
Build:
1. Edge function `geocode`: JWT required; proxies the free US Census geocoder (`geocoding.geo.census.gov`) for an address string; per-user rate limit; returns `{lat, lng, label}` list. Deno tests with recorded responses. The desk stops calling Nominatim directly (A16).
2. Map tiles from env: `VITE_MAP_TILE_URL` and `VITE_MAP_ATTRIBUTION` in `.env.example`, default CARTO Voyager (`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png`). Note under Decisions for Frank: CARTO's free tier fits a pilot; MapTiler is the paid upgrade.
3. Re-check every `security definer` function: `search_path = ''`, anon revoked, caller check present. List any exceptions.
4. Add a pgTAP test that fails if any public table lacks `force row level security` or any public table has a policy for `anon` not listed in an allow-list.
Acceptance checks:
- [ ] Deno and pgTAP tests pass
- [ ] Printed list of every definer function with its checks

## B10 Full-Time Drive Credit, Mileage on the Log and Skills Trained · branch `grok/b10-credit-skills`

Risk: High (changes which hours count toward a student's state total)
Waits for: B01
Decided by Frank (Dec 18): "just attach mileage to the logs and call it a day", plus "a list of skills trained during the session, easily added at the end of each session". Parking practice is real practice, so there's no speed or distance filter.
Context: today a drive earns the lesser of its clock time and its miles at 15 mph, and drives under 0.5 miles are discarded ("Trip Too Short To Save"). Find every place that rule lives before changing it: `grep -rniE "15|mph|0\.5|too.?short|credit" supabase/ apps/mobile/lib apps/dashboard/src` and list each hit in the print-out.
Build:
1. **Credit = clock time.** A drive's credited minutes are its end minus its start, computed on the server (the phone's number is never trusted). Remove the mph cap and the 0.5-mile minimum wherever they live (SQL, edge functions, Dart). Night minutes keep the school's night window.
2. **Mileage is recorded, not judged.** Keep the drive's miles as a plain `numeric` column (miles to 1 decimal; this is distance, not money). Show it on every log: `list_drives`, `pending_signoffs`, the state log PDF and CSV (`export-report`), with a Miles column and a total.
3. **Old drives:** don't recompute signed drives. Add `private.recompute_drive_credit(p_drive_id)` and a dry-run query that lists what each unsigned drive would change to; Frank decides at push time whether to run it.
4. **Skills catalog:** `public.skill_catalog` (id, `school_id` null for the built-in list, `label`, `sort`, `active`), seeded with a built-in list: Parallel parking, Angle parking, Perpendicular parking, Backing up, Three-point turn, Lane changes, Highway merging, Intersections and right of way, Roundabouts, Residential streets, School zones, Railroad crossings, Night driving, Rain or bad weather. Schools can add their own and hide built-ins (owner/admin only).
5. **Skills on a drive:** `public.drive_skills` (drive_id, skill_id, `added_by`), and `public.set_drive_skills(p_drive_id uuid, p_skill_ids uuid[])` (security definer, replaces the set). Allowed: the student on their own drive until it's signed; the instructor on their lesson drive; the family signer on a practice drive when signing. Locked once the drive is signed (sign-off lock stays the rule).
6. **Progress:** `public.student_skill_progress(p_student_id uuid)` returns each catalog skill with times practiced and last practiced date, for the Student page and the family Hours page.
7. Every new table: timestamps, trigger, forced RLS, one policy per action, `to authenticated`, school-scoped through the `private.*` helpers.
Acceptance checks:
- [ ] pgTAP: a 30-minute drive covering 1 mile credits 30 minutes; a 0.2-mile drive is saved and credited
- [ ] pgTAP: night minutes unchanged for a drive that crosses 6 pm
- [ ] pgTAP: student can set skills on their own unsigned drive, not after signing, not on another student's; another school and anon get nothing
- [ ] `export-report` Deno test: PDF and CSV include Miles and Skills columns
- [ ] Print-out lists every place the old 15 mph / 0.5-mile rule was found and what changed there

---

## Push Runbook (Frank and Claude, after Frank types "push")

Grok never runs this. When a backend PR is merged, Claude prepares the push in a review session:

1. Run the B02 parity check (Frank exports `live.csv` from the SQL Editor) and confirm only the merged migration differs.
2. For B01: apply as a check. Every statement is `create or replace` or policy re-creation with live's own text, so it should change nothing; confirm with parity afterward.
3. Apply other migrations one at a time with the dry-run file reviewed first. Record each in `docs/LIVE_MIGRATION_MAP.md`.
4. Edge functions to deploy, in order: `geocode`, `export-report`, `family-invite`, `send-notifications`, then the five `qbo-*` functions once QuickBooks production keys exist.
5. Secrets to set: `LL_ALLOWED_ORIGINS`, `LL_APP_LINK=https://app.licenselogger.com`, `CRON_SECRET`, `RESEND_API_KEY`, QuickBooks client id, secret and webhook verifier.
6. Dashboard toggles (Frank): Auth → Leaked password protection on; Database → Extensions → `pg_cron` and `pg_net` on; then run `supabase/manual/cron_schedules.sql`.
7. Desk deploy: Cloudflare Worker `license-logger` from `apps/dashboard/dist` (`npm run deploy` at the repo root), then open `https://app.licenselogger.com/sign-offs` to confirm deep links work.

## Not in These Plans

- **Phone app:** now planned in `06-PHONE-AUDIT.md`, `07-PHONE-FRONTEND-PLAN.md` (P00 to P14) and `08-PHONE-BACKEND-PLAN.md` (B11 to B15).
- **Spanish**: add `es.json` and a language switch once English copy settles.
- **Card payments** (Stripe or Square): open decision; manual payments stay for now.
