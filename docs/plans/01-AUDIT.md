# LicenseLogger: Full Audit

Dec 17, 2026 · prepared for Frank

**Repos audited:** `fvarallo5/license-logger` @ `d6dbe8a` (Nov 3, 2026, PR #14) and `fvarallo5/licenselogger-site` @ `48749ab`.
**Reference for patterns:** TrekTrack (`fvarallo5/mileage-tracker` @ `5d4c28a`), read-only.

## How This Was Checked

| Check | Result |
|---|---|
| `npm ci && npm run ci` in `apps/dashboard` (format, types, lint, tests, build) | Passes. 20 test files, 62 tests. |
| Every migration applied in order to an empty Postgres 16 with the repo's Supabase stub | All 27 migrations apply. **`seed.sql` fails** at line 169. |
| Every RPC and table the dashboard calls, compared with the migrations | **6 RPCs** the dashboard needs are not in the repo. |
| RLS and policy count on every public table after a fresh build | **3 tables** have RLS on and no policies. |
| Demo build opened in Chrome at 1440 px and 390 px, all 14 routes | 28 screenshots. Findings below. |
| Edge functions read line by line | 2 bugs, 3 deploy gaps. |
| Flutter app (`apps/mobile`) read | Local-only. It can't sign in or sync by default. |
| Live Supabase project `nqfjudwncistygsmcgrq` | **Not checked.** The Supabase connector here has no access to this project, so findings about live come from the repo's own docs. |

## The Short Version

LicenseLogger has a solid backend design and a desk that builds and passes its tests. It isn't ready because four things are missing in between.

1. **The repo can't rebuild production.** Six scheduling functions and the access rules for lessons, reservations and slot templates exist only on live. A fresh staging project from this repo would show an empty schedule and fail every booking.
2. **Nobody can feed the desk real data.** The phone app is local-only unless it's built with a hidden flag, and it has no sign-in screen. Parents who sign in on the web are sent to "Set up your driving school". So no practice drive ever reaches the Sign-offs queue.
3. **The dashboard is organized by build phase, not by job.** Home, Board and Plan show the same calendar and map three ways. Money pages are split across Pay, Payouts, Packages and a hidden QuickBooks page. Raw codes like `btw`, `lot`, `blocked` and `PARTIALLY_PAID` show to users.
4. **There's no CI, no staging and no brand.** No GitHub Actions run. Grok and earlier sessions applied migrations straight to live. The desk is teal, the website is blue and amber, the PWA manifest is navy, and none of them use the new Street-Sign Green brand.

## Findings

Severity: **P0** blocks launch or loses data. **P1** breaks a feature. **P2** hurts ease of use. **P3** is cleanup.
"Fixed by" names the prompt in `03-FRONTEND-PLAN.md` (F##) or `04-BACKEND-PLAN.md` (B##).

### Backend and Data

| ID | Sev | Finding | Evidence | Fixed by |
|---|---|---|---|---|
| A01 | P0 | Six RPCs the desk calls exist only on live: `mark_lesson`, `book_lesson`, `add_block`, `add_slot_template`, `accept_reservation`, `decline_reservation`. | Grep of `supabase/migrations/` finds no definition. `20261020220000_scheduling.sql` header: "Full SECURITY DEFINER RPC bodies already exist on production." | B01 |
| A02 | P0 | `lessons`, `reservations` and `slot_templates` have RLS on and **zero policies** after a fresh build, so every non-service read returns nothing. | Fresh-build catalog query: `lessons\|t\|f\|0`, `reservations\|t\|f\|0`, `slot_templates\|t\|f\|0`. They also lack `force row level security`, unlike every other table. | B01 |
| A03 | P0 | `seed.sql` fails on a fresh build: it inserts `starts_at` into `lessons`, but the column is `start_at`. Local and CI testing can't start. | `psql:seed.sql:169: ERROR: column "starts_at" of relation "lessons" does not exist` | B01 |
| A04 | P0 | Migrations went to live without a gate. Docs say "Frank must type push", but phases 3 to 11 and the Oct 30 pack were applied with MCP `apply_migration`. Repo timestamps don't match live versions. | `docs/DASHBOARD_AUDIT.md` ("Grok/Frank applied phases 3–11 RPCs on live"), `docs/BACKEND_UPGRADES_2026-10-30.md`, `docs/LIVE_MIGRATION_MAP.md` | B00, B01, B02 |
| A05 | P0 | No CI. There's no `.github/` folder; `docs/github-ci.yml` is a copy that never runs. Nothing proves the pgTAP suite (444 checks) or the edge function tests pass. | `ls .github` → missing | B00 |
| A06 | P1 | Money is stored as `numeric(10,2)` / `numeric(12,2)` dollars and summed as JS floats in the browser. You chose whole cents. | `students.balance`, `package_catalog.price`, `invoices.total`, `payments.amount`, `school_members.hourly_rate`; `Payouts.tsx:44` sums `Number(r.amount)` | B05, F09 |
| A07 | P1 | "Sync now" on QuickBooks can never work. The page calls `qbo-sync` with the user's token, but `qbo-sync` only accepts the cron secret, so it always answers 403. | `api.ts` `qboSyncNow` → `functions.invoke("qbo-sync")`; `qbo-sync/index.ts:124` `requireCron(req)` | B07 |
| A08 | P1 | Edge functions send no CORS header unless `LL_ALLOWED_ORIGINS` is set, so the browser blocks every call from the desk (export, family invite, QuickBooks connect). | `_shared/http.ts` lines 1 to 8 | B07 |
| A09 | P1 | Family accounts have no way in. The app only knows "has a school membership" or "create a school". A signed-in parent lands on Onboarding, and `/portal` is only routed inside the staff shell. | `App.tsx` (`!s.current ? <Onboarding/>`), `App.tsx:60` | B03, F12 |
| A10 | P1 | Web family sign-off is missing. `sign_drive` already supports `family_account`, but no screen calls it. | `ll_drives.sql:409`; `PortalApp.tsx` has no `sign_drive` call | F12 |
| A11 | P1 | Today/Needs Attention has no backend. Home works out counts by loading a 5-row page, so the Sign-offs card shows 5 while the menu badge shows 9. | `Home.tsx:79` `pendingDrivesPage(..., 5)` then counts rows | B04, F05 |
| A12 | P1 | Times are shown in the browser's time zone, not the school's `timezone`. An owner travelling, or a school in another zone than its admin, sees wrong lesson times. | `lib/format.ts:3,5` use `toLocale*` with no `timeZone` | F03 |
| A13 | P2 | No search RPC. Finding a student means paging the roster. | No `search_*` function in migrations | B06, F13 |
| A14 | P2 | `scheduled` edge jobs aren't on: `pg_cron` and `pg_net` aren't installed, so reminders, QuickBooks sync and token refresh never run. | `docs/BACKEND_UPGRADES_2026-10-30.md` "Frank dashboard toggles" | B08 |
| A15 | P2 | Security advisor items still open: leaked-password protection off; CSP is report-only. | `BACKEND_UPGRADES` toggles; `public/_headers` uses `Content-Security-Policy-Report-Only` | B09, F14 |
| A16 | P2 | Public OpenStreetMap tile and Nominatim servers are used directly. Their usage policies don't allow an app's production traffic. | `LessonMap.tsx:55`, `LotMap.tsx:23,57` | F06, B09 |
| A17 | P3 | Staff lists load only the first 25 members, so dropdowns on Board, Plan, Fleet and Home drop instructors past 25. | `membersPage(supabase, schoolId, 0)` in 4 pages | F03 |

### Dashboard: Structure and Ease of Use

| ID | Sev | Finding | Evidence | Fixed by |
|---|---|---|---|---|
| U01 | P1 | Home, Board and Plan overlap. Home and Board both show "Schedule & Map" with their own Day/Week/Month and date controls; Board then shows a second lesson list and a second sign-off list below. Board has two "Today" controls and two date pickers. | Screenshots `d-home`, `d-board` | F05, F06 |
| U02 | P1 | The menu is a flat list of 12 items in build-phase order, plus a "Billing" group. QuickBooks is routed but missing from the menu. "Board" and "Plan" don't say what they hold. | `Shell.tsx` `mainNav`, `billingNav` | F02 |
| U03 | P1 | On a phone, tables are cut off: Students loses Progress onward, and Sign-offs hides the Sign, Reject and Void buttons off-screen. | Screenshots `m-students`, `m-drives` | F03, F08 |
| U04 | P2 | Raw database codes show to users: `btw`, `lot`, `pickup`, `blocked`, `PARTIALLY_PAID`, `instructor` (Settings select). A blocked time shows as if "Blocked" were a student. | Screenshots `d-home`, `d-pay`, `d-settings` | F03, F04 |
| U05 | P2 | The Board's lesson list sorts by status before time, so 9:00 AM (taught) shows last under 11:00 AM. | `boardHelpers.ts:58` | F06 |
| U06 | P2 | Copy rules are inconsistent: subtitles are in Title Case ("Today's Lessons Across The School. Filter By Instructor Or Car."), buttons mix "+ Add Student" and "+ Template". | Screenshots, all pages | F04 |
| U07 | P2 | The sidebar ends at the first screen height on long pages, and the active item is teal text on a teal tint, which is hard to read. | Screenshots `d-board`, `d-home` | F01, F02 |
| U08 | P2 | No global search, no detail panel: every student or lesson opens a full page, and coming back loses the list position. | `App.tsx` routes | F13 |
| U09 | P2 | Explanations sit in paragraphs ("Totals update from taught lessons. Saving a pay run will be available once…", the QuickBooks yellow banner that names a docs file). | Screenshots `d-payouts`, `d-quickbooks` | F04 |
| U10 | P3 | "Family portal" is a menu item in the staff desk, and it opens a second top bar inside the first. | Screenshot `d-portal` | F12 |
| U11 | P3 | Payouts shows $35/h while People shows $28 and $26. That's demo data (the mock RPC returns 35), but it means the demo can't be trusted for review shots. | `demo/mockClient.ts` | F15 |

### Brand and PWA

| ID | Sev | Finding | Evidence | Fixed by |
|---|---|---|---|---|
| R01 | P1 | Three different brands, none of them the new one: the desk uses teal `#0f766e`, the site uses blue `#1156c1` and amber, and the PWA manifest uses navy `#0F1B2D`. | `styles.css:30–57`, `site.css:18–29`, `vite.config.ts:17–18` | F01 |
| R02 | P1 | The logo is a blank teal square in the sidebar; the app icon is an "L" with a lime dot. | `Shell.tsx` `.logo-mark`; `public/icon.svg` | F01 |
| R03 | P2 | The fonts don't match the brand sheet: the desk uses Geist, and the brand sheet uses Poppins. | `styles.css:18` | F01 |

### Repo Hygiene

| ID | Sev | Finding | Evidence | Fixed by |
|---|---|---|---|---|
| H01 | P2 | Four prompt files (`docs/GROK_PROMPTS.md`, `docs/DASHBOARD_GROK_PROMPTS.md`, `apps/dashboard/GROK_PROMPTS.md`, `docs/REDESIGN_GROK.md`) and 10 phase docs disagree with each other and with the code. Grok has no single rules file. | `docs/` | B00 |
| H02 | P3 | `web/` (the retired sample desk) is still in the repo, with its own `wrangler.jsonc`. | `web/` | B00 |
| H03 | P3 | `scripts/screenshots.mjs` still uses `#/` hash routes from before BrowserRouter, so its shots open the wrong pages. | `apps/dashboard/scripts/screenshots.mjs` | F15 |
| H04 | P3 | Screenshots are committed in two places (`apps/dashboard/screenshots/`, `docs/shots/`). | — | F15 |

### Phone App (Not in These Two Plans)

| ID | Sev | Finding |
|---|---|---|
| M01 | P0 for launch | `CloudSync` is off unless built with `--dart-define=LL_CLOUD=true`. There's no sign-in screen, no link between the phone user and a `students` row, and no upload queue: a failed upload is lost. |
| M02 | P1 | No family mode in the app. Parents can only sign on the student's phone with initials. |
| M03 | P2 | Build number is `1.0.0+1`, so there's no build-number rule yet. |

You chose **"Both, web first"** for parents, so the family web page is in these plans, and the phone app gets its own plan once the web flow works. Bring TrekTrack's offline queue and sign-in screens over when we write it.

## What We Bring Over From TrekTrack

| TrekTrack lesson | How LicenseLogger uses it |
|---|---|
| One rules file every builder reads (`AGENTS.md`), with hard rules that win over any prompt | `00-AGENTS.md` goes into the repo root first (B00) |
| One page registry drives the menu, routes, guards, search and Today links | F02 |
| Grouped menu (Operate, Money, People) instead of a flat list; phone dock plus "More" | F02 |
| Page kit: PageHeader, Empty, Loading, Error, NoAccess states; one shared list with paging | F03 |
| Needs Attention: one row per problem, newest first, one tap to fix, same rows in the bell | B04, F05 |
| Search palette and a side detail panel instead of page hops | B06, F13 |
| Money is whole cents everywhere, with one formatting helper | B05, F09 |
| Every migration has a `plans/*-dryrun.sql`; builders never touch live; live changes and merges only when Frank types "push" or "merge" | B00 rules |
| Title Case for headers and menus, sentence case for buttons and messages; explanations go in help tips, not paragraphs | F04 |
| "Open on a computer for the full experience" note on pages that are only complete on desktop | F14 |
| Briefs with a risk level, acceptance checks and a printed report at the end | Both plans |

## What's Already Good (Keep It)

- RLS is on and forced for nearly every table, policies use `(select auth.uid())`, and definer functions pin `search_path` (A02 is the exception).
- Signed drives are locked by the database, not just the app.
- State rules for all 50 states plus DC are stored as data, with sources, and unknowns are left empty instead of guessed.
- QuickBooks is push-only with webhooks, uses request ids so retries don't duplicate, and keeps tokens in Vault.
- The desk refuses to start with a secret key.
- The export function, its layout engine and its tests are thorough.
