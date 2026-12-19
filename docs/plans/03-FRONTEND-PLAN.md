# LicenseLogger Frontend Plan (Grok Build Prompts)

Dec 17, 2026 · builds the desk in `02-DASHBOARD-UX-PLAN.md` · fixes the U, R, H and frontend A
findings in `01-AUDIT.md`

## How to Run This Plan

1. **Once, before F00:** put this whole package folder (`00` to `04` files, `brand/`,
   `mockups/`) somewhere Grok can read it, such as `~/Downloads/licenselogger-plan/`. F00 copies
   it into the repo; every later prompt reads it from there.
2. Paste **one prompt per Grok session**, in the order below. Start each session with the
   Kickoff text, then the prompt.
3. When Grok finishes, it prints the **Review Print-Out** (end of this file). Send the
   print-out to Claude. Claude answers **Approved** or with numbered fixes `F05.1, F05.2…`.
   Paste the fixes into the same Grok session. Up to 3 rounds.
4. Type **merge** only after Claude says Approved and CI is green. Then start the next prompt
   from an up-to-date `main`.
5. Prompts in the same wave with no "Waits for" between them can run in parallel sessions.

### Decisions already made

| Decision | Choice |
|---|---|
| Parents | Family web page first (`/family`), phone app later |
| Money | Whole cents (backend B05 converts the database) |
| Database testing | Local stack only (`supabase start`); needs Docker or OrbStack |
| Languages | English now, Spanish-ready (all strings in `en.json`) |

### Kickoff text (paste at the top of every session)

```text
You are building LicenseLogger, a driving-school desk. Repo: fvarallo5/license-logger.
Read AGENTS.md at the repo root first; it wins over this prompt. Read docs/plans/02-DASHBOARD-UX-PLAN.md
for the target design. Work only on the prompt below, on its own branch from an up-to-date main.
Never touch the live Supabase project, never deploy, never merge. When done, run every check in
AGENTS.md §6, push your branch, open a PR, and print the Review Print-Out from the end of
docs/plans/03-FRONTEND-PLAN.md, filled in, as your final message and as the PR description.
```

(F00 copies this package's `01` to `04` files into `docs/plans/` so every later session can read them.)

## Build Order

| Wave | ID | Title | Risk | Waits for |
|---|---|---|---|---|
| A | F00 | Rules, Plans and Brand Assets in the Repo | Low | — |
| A | F01 | Brand Tokens, Fonts, Logo and PWA Icons | Low | F00 |
| A | F02 | Page Registry, New Menu and Shell | Medium | F01 |
| A | F03 | Page Kit, Labels, Time and Money Helpers | Low | F02 |
| A | F04 | Strings File and Copy Guards | Low | F03 |
| B | F05 | Today and Needs Attention | Medium | F04, B04 |
| B | F06 | Schedule: Calendar, Requests and Availability | Medium | F04, B01 |
| B | F07 | Students List and Student Page | Low | F04 |
| B | F08 | Sign-Offs Queue | Medium | F04 |
| B | F09 | Money: Invoices, Packages, Instructor Pay | Medium | F04, B05 |
| B | F10 | Staff and Cars & Lots | Low | F04 |
| B | F11 | Settings and Integrations | Medium | F04, B07 |
| C | F12 | Family Web Page | High | F04, B03 |
| C | F13 | Search Palette and Detail Panel | Low | F07, B06 |
| C | F14 | Phone Layout, PWA and Security Headers | Medium | F05 to F11 |
| C | F15 | Accessibility, End-to-End Tests and Review Screenshots | Low | all above |
| C | F16 | Skills Trained and Mileage in the Desk | Medium | B10, F06, F08, F12 |

If a prompt's backend dependency isn't merged yet, Grok stops at the start and prints
"Blocked on B##" instead of inventing backend code.

---

## F00 Rules, Plans and Brand Assets in the Repo · branch `grok/f00-shell-rules`

Risk: Low
Goal: the repo holds the rules, the plans and the brand files every later prompt relies on, and the old conflicting prompt files are gone.
Build:
1. Add `AGENTS.md` at the repo root (from `00-AGENTS.md`) if it isn't there.
2. Add `docs/plans/01-AUDIT.md`, `02-DASHBOARD-UX-PLAN.md`, `03-FRONTEND-PLAN.md`, `04-BACKEND-PLAN.md` and `docs/plans/mockups/` (the HTML and PNG).
3. Add the brand files (every SVG and PNG in `brand/`) under `apps/dashboard/public/brand/`.
4. Move `docs/GROK_PROMPTS.md`, `docs/DASHBOARD_GROK_PROMPTS.md`, `docs/REDESIGN_GROK.md`, `docs/REDESIGN.md`, `docs/REDESIGN_STYLE.md`, `docs/STYLE-redesign.md` and `apps/dashboard/GROK_PROMPTS.md` into `docs/archive/` with a one-line note at the top of each: "Superseded by docs/plans (Dec 2026)."
5. Add `CLAUDE.md` containing only `@AGENTS.md`.
Out of scope: any code change.
Acceptance checks:
- [ ] `AGENTS.md`, four plan files and all brand files exist at the paths above
- [ ] No prompt file outside `docs/plans/` and `docs/archive/`
- [ ] `npm run ci` still passes

## F01 Brand Tokens, Fonts, Logo and PWA Icons · branch `grok/f01-brand`

Risk: Low
Goal: the whole app wears the Street-Sign Green brand from one token file, in light and dark.
Context: today `styles.css` (2,277 lines) defines teal tokens inline; the manifest is navy; the icon is an "L" (audit R01 to R03).
Build:
1. Create `apps/dashboard/src/styles/tokens.css` with every token in UX plan §6 (light in `:root`, dark in `[data-theme="dark"]` and the `prefers-color-scheme` media query when theme is Auto). Import it first in `main.tsx`.
2. Replace every color literal in `styles.css` with a token. Add a Vitest test that reads `styles.css` and fails on any hex, `rgb(` or `hsl(` literal outside `tokens.css`.
3. Self-host Poppins 600 and 700 as woff2 in `public/fonts/` (download from the google/fonts GitHub repo, OFL licence file included). Headings and `.wordmark` use Poppins; body stays Geist.
4. Restyle the existing sidebar's colors only (F02 replaces it with the rail): active item `--brand-soft` with `--brand-ink` text, and make it `position: sticky; top: 0; height: 100dvh` (fixes U07).
5. Buttons and pills to match the brand sheet: primary (green fill), secondary (white with green border and text), pill with dot (like "Verified").
6. PWA: in `vite.config.ts` set `theme_color: "#006B3F"`, `background_color: "#FFFFFF"`, name "LicenseLogger", short name "LicenseLogger"; icons `brand/icon-192.png`, `brand/icon-512.png`, maskable `brand/icon-192-maskable.png`, `brand/icon-512-maskable.png`. `index.html`: favicon `brand/favicon.svg` with `brand/icon-32.png` fallback, `apple-touch-icon` `brand/icon-180.png`, `<meta name="theme-color" content="#006B3F">`. Delete the old `public/icon*.png` and `icon.svg`.
7. Sign-in page: `logo-on-light.svg` above the form.
Out of scope: layout or menu changes (F02).
Acceptance checks:
- [ ] Screenshot of Home, Students and the sign-in page in light and dark, desktop and 390 px phone
- [ ] Color-literal test passes; axe contrast passes on Home and Students in both themes
- [ ] `npm run build` output manifest has the new colors and icons (paste the manifest JSON)
- [ ] Lighthouse PWA "installable" passes on `npm run preview`

## F02 Page Registry, New Menu and Shell · branch `grok/f02-shell`

Risk: Medium (route guards)
Goal: every page is one registry entry, and the menu, routes, guards and redirects all come from it, grouped by job.
Context: `App.tsx` hand-lists routes; `Shell.tsx` hand-lists menu items in a 240 px sidebar; QuickBooks is routed but not in the menu (U02). The new menu is TrekTrack's narrow icon rail (UX plan §3). TrekTrack reference (read-only, cite paths in the print-out): `frontend/src/components/manager/Shell.jsx` (`renderRailButton`, nest tabs), `frontend/src/styles/ice.css` ("Narrow rail" block), `frontend/src/styles/headerRail.test.js`, `frontend/src/lib/deskNest.js`, `frontend/src/lib/phoneNav.js`, `frontend/src/context/DeskNav.jsx`.
Build:
1. `src/shell/pages.ts`: one entry per page in UX plan §2 with `id`, `path`, `rail` (the rail item id it belongs to; pages sharing one show as nest tabs), `railLabelKey` (one short word), `titleKey` (page title), `foot` (Help sits in the rail foot), `icon` (lucide name), `roles` (`owner`, `admin`, `front_desk`, `instructor`), `needs` (a `perms()` key such as `viewBilling`), `dock` (slot number or null), `money` (boolean), `desktopOnly` (boolean), `instructorVariant` (label key for "My Schedule" etc.).
2. `src/shell/AppRoutes.tsx` builds `<Routes>` from the registry. A page the role can't open shows `NoAccess` (F03 adds it; until then a placeholder), never a redirect to Home.
3. Redirects for every old path in UX plan §2 (`/board` → `/schedule`, `/plan` → `/schedule?tab=availability`, `/drives` → `/sign-offs`, `/quickbooks` → `/school/settings/integrations`, and so on).
4. New `Shell` per UX plan §3: an **84 px icon rail** (`--rail-w: 84px`, white, right border, sticky, full height) with the app icon at the top, one 76 px button per rail item (20 px outline icon above a 12 px / 600 label, ellipsis, 44 px minimum hit area, active = `--brand-soft` tile with `--brand-ink` icon and label, `aria-current="page"`), badges as a dot on the icon with the count in the accessible name, and the rail foot (Help, account avatar). The account menu holds name, role label, school switcher (2+ schools), theme Auto/Light/Dark and Sign out. Top bar: school name, search box placeholder (F13 wires it), bell placeholder (F05 wires it). "Family portal" leaves the staff menu.
4a. `PageHeader` renders nest tabs (`role="tab"`, arrow keys, Home and End) for every rail item with more than one page, reading the registry. A nested page lights its parent rail item.
5. Instructors get the rail labels and page titles in UX plan §2 (rail "Schedule", page "My Schedule").
6. The rail stays 84 px from 768 px up; under 768 px it's hidden (F14 adds the phone dock; until then a menu button opens the rail as a drawer).
7. Tests: registry is the only source of routes, rail items and nest tabs (a test walks the registry and the rendered rail for each role); every old path redirects; a page outside a role shows NoAccess; a CSS test like TrekTrack's `headerRail.test.js` asserts `--rail-w: 84px`, 12 px labels with `nowrap`, and the 44 px hit area; a test fails if any rail label is longer than 10 characters.
Out of scope: page content changes.
Acceptance checks:
- [ ] Rail and nest tabs per role match the tables in UX plan §2 (test plus a screenshot per role)
- [ ] Side-by-side screenshot of the rail next to TrekTrack's desk rail at 1440 px
- [ ] Every old path redirects (table-driven test)
- [ ] `grep -n "<Route " src` only finds `AppRoutes.tsx`
- [ ] axe passes on the shell in both themes

## F03 Page Kit, Labels, Time and Money Helpers · branch `grok/f03-page-kit`

Risk: Low
Goal: every page is built from the same parts, no raw code ever reaches the screen, and every time and amount is formatted one way.
Build:
1. `src/components/kit/`: PageHeader, Card, Toolbar, Tabs (URL `?tab=`), FilterChips, DataTable (sticky header, sort, row menu, selection, turns into cards under 720 px with a `cardRender` prop), StatusPill, ProgressBar (with "still needed" text), SidePanel (URL `?panel=`), ConfirmDialog, Toast, EmptyState, LoadingState (skeleton rows), ErrorState (Retry), NoAccess, InfoTip, NoticeBanner, SplitButton, Avatar. One story-style test file per component.
2. `src/lib/labels.ts`: label maps for every code in UX plan §7, typed against `database.types.ts`. A test fails if any status or kind check value in the migrations (parse `supabase/migrations/*.sql` for `check (status in (...))` and `check (kind in (...))`) has no label.
3. `src/lib/time.ts`: `formatTime`, `formatDate`, `formatDateTime`, `formatRange`, `dayBounds` that all take the school's `timezone` (from `useSchool().schools.timezone`), using `Intl.DateTimeFormat` with `timeZone`. Replace `lib/format.ts` date helpers and every `toLocale*` call (fixes A12). Test with `America/Chicago` and `America/New_York` and a DST boundary.
4. `src/lib/money.ts`: `formatCents(cents)`, `sumCents(list)`, `parseDollarsToCents(text)` (rejects more than 2 decimals and negatives), with tests. Pages keep using dollars until F09; only the helpers land here.
5. `src/lib/useAllMembers.ts`: loads every staff member (pages through all of them), so instructor dropdowns no longer stop at 25 (fixes A17). Replace the four `membersPage(..., 0)` calls.
Out of scope: page redesigns.
Acceptance checks:
- [ ] Label coverage test passes; `grep -rn "toLocale" src --include=*.tsx` returns nothing
- [ ] DataTable renders cards at 390 px (screenshot)
- [ ] All kit components pass axe

## F04 Strings File and Copy Guards · branch `grok/f04-strings`

Risk: Low
Goal: every user-facing string lives in one English message file, written to the copy rules, so Spanish can be added later by translation only.
Build:
1. `src/l10n/en.json`, `src/l10n/index.ts` with `t(key, vars)` and a `useT()` hook. Keys `<area>.<part>.<name>`; `{name}` placeholders.
2. Move every string in `src/` (pages, components, shell, toasts, errors in `lib/api.ts` `friendly()`) into `en.json`.
3. Rewrite copy to AGENTS.md §4: Title Case for titles, headers, tabs, menu and column headers; sentence case for subtitles, buttons, labels and messages. Drop "+" from button text (use a plus icon). Move paragraph explanations into InfoTips (fixes U06, U09). Remove every mention of docs files, phases and function names from user-facing text.
4. Copy guard tests: (a) an ESLint rule or test that fails on string literals in JSX text and in `aria-label`, `title`, `placeholder`; (b) Title Case check for keys under `*.title`, `*.header`, `*.tab`, `nav.*`, `*.column.*`; (c) sentence case check for `*.button.*`, `*.label.*`, `*.hint.*`, `*.error.*`; (d) every key used in code exists and every key in `en.json` is used.
Out of scope: Spanish.
Acceptance checks:
- [ ] Guard tests pass; list of rewritten strings (before → after) for the 20 most visible
- [ ] Screenshots of Board and Payouts showing the new copy

## F05 Today and Needs Attention · branch `grok/f05-today`

Risk: Medium
Waits for: B04 (`attention_items` RPC)
Goal: the landing page tells each person what needs them right now and what's happening today, with one tap to act. Match `docs/plans/mockups/today-desktop.png`.
Context: Home today duplicates Board's calendar and map, and counts sign-offs from a 5-row page (A11, U01). TrekTrack reference: `frontend/src/lib/needsAttention.js`, `lib/attentionBell.js`, `components/manager/AttentionBell.jsx`, `lib/todayWidgets.js`.
Build:
1. `src/lib/attention.ts`: types for `attention_items` rows, sort (newest first, ties by kind then id), the route and action for each kind, the label key for each kind. Table-driven tests.
2. Today page per UX plan §4: header with date and counts; four count cards from `attention_counts`; Needs Attention list (8 rows, "See all" opens `/attention`); Today's Lessons timeline with a now line (lessons from `school_schedule` for today in the school's zone); setup checklist that hides when complete.
3. Instructor Today: their lessons, their lesson drives to sign, their next student's progress.
4. Bell in the top bar: count (in its accessible name), popover with the same rows, refreshes every 60 s and on focus.
5. Remove the calendar grid and map from Today. Delete `Home.tsx` once Today replaces it.
Acceptance checks:
- [ ] Bell count equals the Needs Attention total and the Sign-Offs badge (one source)
- [ ] Each row's action opens the right page or panel (Vitest plus Playwright)
- [ ] Owner, front desk and instructor screenshots, desktop and phone

## F06 Schedule: Calendar, Requests and Availability · branch `grok/f06-schedule`

Risk: Medium
Waits for: B01 (scheduling RPCs and policies in the repo, so the local stack works)
Goal: one Schedule page replaces Board and Plan, with one toolbar, instructor lanes, a map toggle and a side panel for each lesson.
Context: Board and Plan (`pages/Board.tsx` 454 lines, `pages/Plan.tsx` 525 lines), `components/LessonCalendar*.tsx`, `CalendarMapSplit.tsx`, `LessonMap.tsx`, `WeekStripView.tsx`, `lib/offline.ts` (keep the offline lesson-mark queue).
Build:
1. `/schedule` with tabs Calendar, Requests (badge), Availability per UX plan §4.
2. One toolbar: Today, previous, range label, next, Day/Week/Month, Instructor, Car, Map toggle. Delete the duplicate date controls (U01).
3. Day view with instructor lanes; week and month as specified; blocked time hatched and labelled "Blocked time" (U04). Lessons sorted by start time everywhere (U05).
4. Lesson side panel with Mark taught (primary), No-show, Cancel, Reassign, Open student. Marks still queue offline.
5. Click empty slot: Book lesson / Block time dialogs (`book_lesson`, `add_block`). Drag to move uses `reassign_lesson` or a move RPC if B01 adds one; otherwise moving is out of scope and noted.
6. Requests tab: Accept / Decline with reason (`accept_reservation`, `decline_reservation`).
7. Availability tab: template cards, add/edit/pause (`add_slot_template`).
8. Map: switch tiles to the provider in B09 (`VITE_MAP_TILE_URL` and attribution from env; default CARTO Voyager). No direct `tile.openstreetmap.org` (fixes A16).
9. Instructors see only their own lessons and no instructor filter.
10. Delete `Board.tsx`, `Plan.tsx` and any component only they used.
Acceptance checks:
- [ ] Book, block, mark taught, reassign, accept and decline work against the local stack (Playwright)
- [ ] Offline mark test still passes
- [ ] Screenshots: day, week, month, map split, panel, requests, availability; desktop and phone

## F07 Students List and Student Page · branch `grok/f07-students`

Risk: Low
Goal: the roster shows progress and what's waiting at a glance, and each student's record is organized in tabs.
Build:
1. List per UX plan §4 with filter bar, progress bars, "2 to sign" pill, cards on phones.
2. Split button "Add student" / "Link app student" (existing `add_student`, `request_student_link`).
3. Student page with tabs Overview, Drives, Lessons, Billing, Family, Documents. Reuse `student_rule_progress`, `list_drives`, `state_resources`, `export-report`. Billing tab only for money roles.
4. Export buttons show a clear message if the export function isn't deployed (keep today's handling) without naming the function.
Acceptance checks:
- [ ] Search, filters and paging keep their values in the URL
- [ ] Each tab renders its Empty, Loading and Error states (tests)
- [ ] Screenshots of list and every tab, desktop and phone

## F08 Sign-Offs Queue · branch `grok/f08-sign-offs`

Risk: Medium (sign-off actions)
Goal: staff clear lesson sign-offs fast and see which practice drives are waiting on families.
Build:
1. `/sign-offs` with filter chips Waiting on school / Waiting on family / All.
2. Lesson drives: Sign (primary), Reject and Void (reason required, at least 3 characters) in the row menu. Practice drives: "Family signs" plus "Remind family" (calls `send-notifications` enqueue RPC if B08 adds one; otherwise the button is hidden and noted).
3. Bulk select and "Sign selected" for lesson drives, one RPC call per drive with a progress toast and a summary of any failures.
4. Phone cards with the action visible (fixes U03).
5. The menu badge, bell and this page use one count.
Acceptance checks:
- [ ] Sign, reject, void and bulk sign against the local stack (Playwright); signed drives leave the list
- [ ] An instructor can't see Void (test)
- [ ] Screenshots desktop and phone

## F09 Money: Invoices, Packages, Instructor Pay · branch `grok/f09-money`

Risk: Medium (money display)
Waits for: B05 (cents columns and RPCs)
Goal: every amount in the desk comes from whole cents and is shown one way.
Build:
1. Switch `lib/api.ts` money reads and writes to the `*_cents` columns and RPC arguments from B05. Delete every `Number(...).toFixed(2)` on money.
2. Invoices & Payments page per UX plan §4 with the totals strip (sums from the server, not the browser).
3. Record payment dialog parses with `parseDollarsToCents`, shows the new balance before saving.
4. Packages as cards; Instructor Pay with the period picker, total row from the server and CSV export.
5. Money pages and columns hidden for roles without `viewBilling` (NoAccess on direct URL).
Acceptance checks:
- [ ] `grep -rn "toFixed" src/pages` finds no money values
- [ ] Record a $123.45 payment on a $550.00 invoice and see $426.55 balance (Playwright, local stack)
- [ ] Screenshots of each money page

## F10 Staff and Cars & Lots · branch `grok/f10-staff-fleet`

Risk: Low
Build:
1. Staff page per UX plan §4 with license expiry warnings (30 days amber, past red), invites under the table, Invite staff dialog with role select (labels, not codes).
2. Cars & Lots with tabs; due dates color-coded; lot search through B09's geocode function (no direct Nominatim call, fixes A16).
Acceptance checks:
- [ ] Invite, revoke, add car, edit compliance dates, pin a lot (Playwright)
- [ ] Screenshots desktop and phone

## F11 Settings and Integrations · branch `grok/f11-settings`

Risk: Medium
Waits for: B07 (QuickBooks sync-now RPC and CORS fix)
Build:
1. Settings with a left sub-menu: School Profile, Booking Rules, Lesson Types, Integrations, Notifications, Danger Zone. Time zone select lists US zones first with friendly names.
2. Integrations: QuickBooks card shows status, last sync, errors in plain words; Connect, Disconnect and "Sync now" (calls the new RPC from B07). If QuickBooks isn't enabled for the deployment, the card says "QuickBooks isn't available yet" with no file names.
3. Notifications: which emails go out (sign-off reminders, family invites), with on/off per school if B08 adds the setting; otherwise read-only list.
Acceptance checks:
- [ ] Save school profile and booking rules (Playwright)
- [ ] Screenshots of every section

## F12 Family Web Page · branch `grok/f12-family`

Risk: High (family access and signing)
Waits for: B03 (`my_account_context` RPC)
Goal: a parent who signs in lands on their own simple page, sees hours by the state's rules and signs practice drives.
Build:
1. On sign-in, call `my_account_context()`. Route: staff with a school → desk; family or student without a school role → `/family`; both → desk with an account-menu link "Switch to family view"; neither → a choice: "Set up a driving school" or "I'm a parent or student" (enter an invite code, `redeem_family_invite`).
2. Family shell: white top bar with `logo-on-light.svg`, student switcher if linked to more than one, dock on phones. No school menu.
3. Pages per UX plan §2: Hours (`student_rule_progress`), Sign Drives (`sign_drive` with `p_method = 'family_account'`, reject with reason), Lessons (upcoming plus request a lesson with `request_slot`), Billing (read-only), Documents (export).
4. `/portal` redirects to `/family`. Remove `pages/portal/PortalApp.tsx` and the staff-menu link.
5. Copy uses the family's words ("your teen", "practice drive"), all from `en.json`.
Acceptance checks:
- [ ] Seeded family user lands on `/family`, signs a pending practice drive, and the drive shows Signed in the desk (Playwright, local stack)
- [ ] A family user opening `/students` gets NoAccess
- [ ] Screenshots desktop and phone

## F13 Search Palette and Detail Panel · branch `grok/f13-search`

Risk: Low
Waits for: B06 (`desk_search` RPC)
Build:
1. Palette on ⌘K / Ctrl-K and the top bar box: students, staff, cars, pages from the registry. Arrow keys, Enter, Esc. Recent items in localStorage per user and school.
2. Student and lesson results open the SidePanel; pages navigate.
Acceptance checks:
- [ ] Keyboard-only test; axe on the open palette
- [ ] Results respect role (front desk without pay access gets no money pages)

## F14 Phone Layout, PWA and Security Headers · branch `grok/f14-phone-pwa`

Risk: Medium (service worker, CSP)
Build:
1. Phone dock per UX plan §2 (4 items plus More sheet), safe-area insets, 44 px targets.
2. "Open on a computer for the full experience" note on pages marked `desktopOnly`.
3. Offline banner when the browser is offline; queued lesson marks count shown.
4. Update prompt when a new service worker is waiting (keep `PwaChrome` behavior, restyle).
5. `public/_headers`: switch CSP from Report-Only to enforced, add the map tile host from B09, keep `frame-ancestors 'none'` (fixes A15 part).
6. Remove the iOS pinch-zoom block in `main.tsx` (it breaks accessibility zoom).
Acceptance checks:
- [ ] Screenshots of every page at 390 px and 768 px
- [ ] No CSP violations in the console on any page (Playwright collects them)
- [ ] Lighthouse PWA and accessibility scores pasted

## F15 Accessibility, End-to-End Tests and Review Screenshots · branch `grok/f15-qa`

Risk: Low
Build:
1. axe on every registry page in both themes; fix every serious or critical issue.
2. One Playwright spec per menu group against the local stack and seed.
3. Fix `scripts/screenshots.mjs` for BrowserRouter paths (H03), make it walk the registry for each role at 1440 px and 390 px, and write to `apps/dashboard/screenshots/` (gitignored). Delete committed screenshots in `docs/shots/` and `apps/dashboard/screenshots/` (H04).
4. Make demo data consistent (pay rates, counts) so review shots can be trusted (U11).
Acceptance checks:
- [ ] Zero serious or critical axe issues (paste the summary)
- [ ] All Playwright specs pass in CI
- [ ] Screenshot set attached to the PR

## F16 Skills Trained and Mileage in the Desk · branch `grok/f16-skills`

Risk: Medium (touches sign-off screens)
Waits for: B10, F06, F08, F12
Goal: staff and families see each drive's miles and the skills practiced, and an instructor adds skills in a few taps when a lesson ends.
Build:
1. `components/SkillPicker.tsx`: chips from `skill_catalog` (school's own plus active built-ins), multi-select, "Save" and "Skip", big tap targets on phones. Labels from `en.json` for built-ins; school-added labels shown as typed.
2. Schedule lesson panel: "Mark taught" opens the picker for the lesson drive (skippable); saves with `set_drive_skills`. Works with the offline mark queue (skills queue with the mark).
3. Sign-Offs: each row shows Miles and skills as small pills; the sign panel lets the instructor add or change skills before signing. Bulk sign leaves skills as they are.
4. Student page Overview: "Skills Practiced" card from `student_skill_progress` (times practiced, last date; not-yet-practiced skills greyed). Drives tab gets Miles and Skills columns.
5. Family Sign Drives (F12): show miles and skills on each drive; the family can add skills before signing.
6. Settings > Booking Rules (or a new "Skills" group): owner/admin can add a school skill and hide built-ins.
7. Remove any copy about "too short", "15 mph" or credited vs clock time.
Acceptance checks:
- [ ] Mark taught → pick 2 skills → Save shows them on Sign-Offs and the Student page (Playwright, local stack)
- [ ] Skills can't be changed on a signed drive (UI hides the picker; RPC refuses)
- [ ] `grep -rniE "too short|15 ?mph" apps/dashboard/src` finds nothing
- [ ] Screenshots desktop and phone of the picker, Sign-Offs and Student Overview

## Review Print-Out (Grok fills this in at the end of every prompt)

```text
LICENSELOGGER REVIEW PRINT-OUT
Prompt: F## <title>            Branch: grok/f##-<slug>        PR: #<number>
Commit: <short sha>            Base main: <short sha>          Round: 1 | 2 | 3

1. WHAT CHANGED (one line per file, grouped)
   added:    <path> — <why>
   changed:  <path> — <why>
   deleted:  <path> — <why>

2. ACCEPTANCE CHECKS (copy each box from the prompt, then the evidence)
   [x] <check> — <command output line, test name, or screenshot file name>
   [ ] <check> — NOT MET: <why>

3. CHECK RESULTS (paste the last lines of each)
   npm run ci:            <pass/fail + test count>
   supabase test db:      <pass/fail + count, or "not touched">
   deno test:             <pass/fail, or "not touched">
   CI on PR:              <green/red + link>

4. SCREENSHOTS (file names attached to the PR)

5. DEVIATIONS FROM THE PROMPT (and why)

6. DECISIONS FOR FRANK (product, pricing, legal, account; each with the option taken)

7. FOLLOW-UPS (ideas not built)

8. KNOWN ISSUES (anything you saw break or couldn't test)
```
