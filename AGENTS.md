# LicenseLogger: Rules for Every AI Builder

Save this file as `AGENTS.md` at the repo root (prompt B00 or F00 does it). It applies to every
builder (Grok, Claude or anyone else) and always wins over a prompt. If a prompt conflicts with
existing code, take the recommended option and note it in the report. If it conflicts with these
rules, follow the rules and list the conflict under "Decisions for Frank".

LicenseLogger is a driving-school desk (React PWA in `apps/dashboard`), a family web page
(`/family` in the same app), a Flutter student app (`apps/mobile`) and one Supabase Postgres
backend (`supabase/`). Product: LicenseLogger. Company: UltraForge LLC.

## 1. Hard Rules (Never Break)

- **Never touch the live Supabase project** (`nqfjudwncistygsmcgrq`). No `supabase link`,
  `db push`, `db pull`, `db dump`, `functions deploy`, MCP `apply_migration` or `execute_sql`
  against it. Use only the local stack (`supabase start`, `supabase db reset`,
  `supabase test db`). The only hosted command allowed is the read-only
  `supabase projects list`, plus any command with `--help`.
- **`supabase/seed.sql` is local-only** test data with known passwords. Never send it anywhere.
- **Never deploy.** No Cloudflare (`wrangler deploy`), no edge function deploys, no app stores,
  no Intuit, Resend or Stripe account changes.
- **`fvarallo5/mileage-tracker` (TrekTrack) is read-only.** Read it for patterns. Never edit it.
- **Merge only when Frank types "merge"**, and only the PR he names. Live changes happen only
  after Frank types "push", in a separate review session, never in a build session.
- **One prompt = one branch = one PR.** Branch name: `grok/<id>-<slug>`, e.g.
  `grok/f05-today`. Don't mix prompts and don't add work the prompt doesn't ask for. Put ideas
  under Follow-Ups in the report.
- **Never push to `main`** and never force-push. Push only your own branch.
- **Commit only the files you meant to change.** Name them in `git add`. Never `git add -A`,
  `git add .` or `commit -a`.
- **No secrets in the repo.** Keys live in gitignored `.env.local` files; `.env.example` holds
  placeholders. The browser never holds a `service_role` or `sb_secret_` key and never calls
  QuickBooks, Resend or any paid API directly. Those calls run in edge functions.
- **Stop and ask Frank only** for a product, pricing, legal or account decision, or after 3
  failed review rounds. Decide everything else yourself, take the recommended option, and list
  it under "Decisions for Frank".

## 2. Risk Levels

| Risk | Covers | Review |
|---|---|---|
| Low | Screens, copy, styles, docs | CI + Claude review of the report |
| Medium | New RPCs or tables, money display, invites and roles UI | Claude reviews migration and RLS line by line |
| High | RLS changes, sign-off and drive lock, money storage, QuickBooks, family access, public endpoints | Claude reviews line by line before merge; Frank decides if it's rebuilt by Claude |

Each prompt states its risk.

## 3. Database

- Every migration goes in `supabase/migrations/<timestamp>_<name>.sql` and has a matching
  `plans/<name>-dryrun.sql`: a header saying what it creates and drops, then `begin;`, the
  migration exactly, catalog queries that show the result, and `rollback;`.
- Never edit a migration that's already in `main`. Write a new one.
- **Every table** has: `created_at` and `updated_at` (`timestamptz not null default now()`)
  with the shared `private.touch_updated_at()` trigger; RLS enabled **and forced**; one policy per
  action; school-scoped tables check the row's own `school_id` with the existing `private.*`
  helpers (`private.user_school_ids()`, `private.desk_school_ids()`, `private.manager_school_ids()`, `private.pay_school_ids()`, `private.visible_student_ids()`, `private.family_student_ids()`). Never
  `using (true)` except on read-only global tables (state rules), and never assume a single
  "current school".
- Every policy that calls a `private.*` helper says `to authenticated`.
- Security-definer functions pin `search_path = ''`, check the caller's rights themselves, and
  `revoke all ... from public, anon` before granting `execute` to `authenticated`.
- Helpers only policies call go in `private`. Only RPCs the apps call go in `public`.
- Every new table, policy or RPC has pgTAP tests in `supabase/tests/database/` proving a member
  of another school can't read, insert, update, delete or call it, and `anon` gets nothing.
- **Money is whole cents**: `bigint` columns named `*_cents`, `number` (integer) in TypeScript,
  `int` in Dart. No `numeric` dollars, no floats, no money math in components. Use
  `apps/dashboard/src/lib/money.ts` (`formatCents`, `sumCents`, `parseDollarsToCents`).
- **Times** are `timestamptz` in UTC and shown in the school's `timezone` with
  `apps/dashboard/src/lib/time.ts`. Never call `toLocaleString` without `timeZone`.
- After any schema change, regenerate `apps/dashboard/src/lib/database.types.ts` with
  `supabase gen types typescript --local`.

## 4. UI Copy and Strings

- **Title Case** for menu items, tabs, page titles, headers, card titles, table column headers
  and settings group labels. Lowercase a, an, the, and, or, &, of, to, in, on, for, with, at,
  by, per unless first. Brand spellings stay exact: LicenseLogger, QuickBooks, DMV, PDF, CSV.
- **Sentence case** for buttons, field labels, hints, descriptions, status pills,
  placeholders and messages.
- **Every user-facing string** comes from `apps/dashboard/src/l10n/en.json` through `t()`.
  No string literals in JSX. Keys are `<area>.<part>.<name>`. Use `{name}` placeholders, never
  string joins. (English only for now; the file layout is ready for `es.json`.)
- **Never show a raw code.** Database values (`btw`, `lot`, `partially_paid`, `front_desk`)
  go through the label maps in `apps/dashboard/src/lib/labels.ts`.
- Explanations go in an InfoTip, an EmptyState or a NoticeBanner, not plain paragraphs. Keep
  visible text only where it prevents a mistake with money, sign-offs or deleting.

## 5. Brand

Primary **Street-Sign Green `#006B3F`**, secondary **Reflective White `#FFFFFF`**. Use the
tokens in `apps/dashboard/src/styles/tokens.css` only. Never hardcode a color in a component.
Logo and icons live in `apps/dashboard/public/brand/`. Headings and the wordmark use Poppins;
body text uses Geist (already bundled).

## 6. Definition of Done

1. `npm run ci` passes in `apps/dashboard` (format, typecheck, lint with zero warnings, tests,
   build).
2. `supabase db reset && supabase test db` passes when `supabase/` changed.
3. `deno test` passes in `supabase/functions` when functions changed.
4. New behavior has new tests. Every new page has an axe check and a Playwright smoke test.
5. CI is green on the PR.
6. The **Review Print-Out** (end of each plan) is filled in and pasted as the PR description.
7. The diff holds only what the prompt asked for, plus dry-run files and regenerated types.

Then stop and wait for Claude's review and Frank's "merge".
