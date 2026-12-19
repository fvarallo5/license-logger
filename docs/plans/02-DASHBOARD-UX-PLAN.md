# LicenseLogger Desk: Dashboard UX Plan

See `mockups/today-desktop.png` for the Today page in the new brand.

Dec 17, 2026 · the target design that `03-FRONTEND-PLAN.md` builds

## 1. Principles

1. **Organize by job, not by feature.** Each menu item answers one question a school person
   asks during the day: what needs me, when is everyone driving, how is this student doing,
   what do I sign, who owes what.
2. **One place for each thing.** The calendar lives only on Schedule. Today links to it; it
   doesn't copy it. Sign-offs live only on Sign-Offs; Today shows how many and links there.
3. **Show the next action, not the data dump.** Every row has one primary action on the right
   (Sign, Accept, Record payment, Assign). Everything else goes in a row menu.
4. **Open details beside the list.** Clicking a student, lesson or drive opens a side panel.
   The list stays where it was. A full page is only for a student's whole record.
5. **Plain words.** No database codes, no file names, no "phase" language. Times always in the
   school's time zone.
6. **Same layout on every page**: PageHeader (title, one-line subtitle, primary button), a
   filter bar, the content, and the same Empty, Loading, Error and NoAccess states.
7. **Phone is a first-class desk** for instructors and owners on the go: bottom dock, cards
   instead of wide tables, big tap targets.

## 2. Menu (Information Architecture)

One page registry (`src/shell/pages.ts`) defines every page: id, path, rail item, label key,
icon, roles, phone dock slot and whether it holds money. The rail, header tabs, routes, guards,
search and Today's links all read it.

The left menu is a **narrow icon rail like TrekTrack's desk** (84 px, icon above a short label).
A rail has no room for group headings, so each group with several pages becomes **one rail
item**, and its pages show as **tabs in the page header** (TrekTrack calls these nest tabs).
Money is one rail item with Invoices, Packages and Instructor Pay as header tabs.

### Owner, Admin and Front Desk

| Rail item (label) | Header tab | Path | Replaces | What it answers |
|---|---|---|---|---|
| **Today** | — | `/` | Home | What needs me right now, and what's happening today |
| **Schedule** | Calendar · Requests · Availability | `/schedule` | Board + Plan | Who is driving when, with which car; booking requests; availability |
| **Students** | Enrolled · Join Requests · Former | `/students` | Students | Who is enrolled and how close they are to the state's hours |
| **Sign-Offs** | — | `/sign-offs` | Drives (Sign-offs) | Which drives are waiting, and who has to sign them |
| **Money** | Invoices | `/money/invoices` | Pay | Who owes what; record a payment |
| | Packages | `/money/packages` | Packages | What the school sells |
| | Instructor Pay | `/money/instructor-pay` | Payouts | What each instructor earned this period |
| **Staff** | — | `/school/staff` | People | Who works here, roles, invites, license expiry |
| **Cars** | Cars · Lots | `/school/fleet` | Fleet | Cars, compliance dates, meeting lots |
| **Settings** | (left sub-menu inside the page) | `/school/settings` | Settings + QuickBooks | School profile, booking rules, integrations, notifications |
| *(rail foot)* **Help** | — | `/help` | — | How-to articles |
| *(rail foot)* account avatar | — | — | — | Opens the account menu |

Rail labels stay one short word (they're 12 px in a 76 px button and cut off with "…"
otherwise). The page title can be longer: the rail says "Money", the page header says
"Invoices & Payments"; the rail says "Cars", the page says "Cars & Lots".

Front desk sees Money only if `access.pay` is on, and Settings only if they're an admin.
Old paths (`/board`, `/plan`, `/drives`, `/people`, `/pay`, `/payouts`, `/packages`, `/fleet`,
`/settings`, `/quickbooks`) redirect to the new ones so old links and bookmarks keep working.

### Instructor

| Rail label | Page title | What changes for them |
|---|---|---|
| **Today** | Today | Their lessons today as a timeline, their sign-offs waiting, next student's progress |
| **Schedule** | My Schedule | Schedule filtered to them, no instructor filter, can't reassign |
| **Students** | My Students | Students assigned to them |
| **Sign-Offs** | Sign-Offs | Only lesson drives they can sign |
| **My Pay** | My Pay | Their own hours and earnings for the period (read-only) |

### Family (separate shell at `/family`, no school menu)

| Page | What it answers |
|---|---|
| **Hours** | How close my teen is, by the state's own rules, with "still needed" in plain words |
| **Sign Drives** | Practice drives waiting for my signature (sign or reject with a reason) |
| **Lessons** | Upcoming lessons; request a lesson from the school's open slots |
| **Billing** | Invoices and payments (read-only) |
| **Documents** | State log PDF and hours report downloads |

`/portal` redirects to `/family` (the website links to `/portal`).

### Phone Dock

| Role | Dock (4 + More) |
|---|---|
| Owner, admin, front desk | Today · Schedule · Students · Sign-Offs · More |
| Instructor | Today · My Schedule · Sign-Offs · My Students · More |
| Family | Hours · Sign Drives · Lessons · More |

"More" opens a sheet with the rest of the menu, the school switcher, theme and sign out.
Pages that are only complete on a computer (Settings > Integrations, Instructor Pay, Cars &
Lots map) show "Open on a computer for the full experience" in their header.

## 3. Shell (TrekTrack-Style Rail)

```
┌────────┬─────────────────────────────────────────────────────────────────────┐
│ [icon] │ Lone Star Driving Academy ▾   🔍 Search students, staff…  ⌘K   🔔 6 │ ← top bar
│        ├─────────────────────────────────────────────────────────────────────┤
│  ▣     │ Invoices & Payments                         [Record payment]        │ ← PageHeader
│ Today  │ [Invoices] [Packages] [Instructor Pay]                              │ ← nest tabs
│        ├─────────────────────────────────────────────────────────────────────┤
│  ▦ •   │                                                                     │
│Schedule│   page content                                                      │
│  ☺     │                                                                     │
│Students│                                                                     │
│  ✓ 9   │                                                                     │
│Sign-Off│                                                                     │
│ (▣)    │  ← active: soft green tile, green icon and label                    │
│ Money  │                                                                     │
│  ☻     │                                                                     │
│ Staff  │                                                                     │
│  🚗    │                                                                     │
│ Cars   │                                                                     │
│  ⚙     │                                                                     │
│Settings│                                                                     │
│   ⋮    │                                                                     │
│  ?     │                                                                     │
│ Help   │                                                                     │
│ (DW)   │  ← account avatar                                                   │
└────────┴─────────────────────────────────────────────────────────────────────┘
```

Copy TrekTrack's desk rail (`mileage-tracker` @ `5d4c28a`, read-only:
`frontend/src/components/manager/Shell.jsx` `renderRailButton`, `frontend/src/styles/ice.css`
"Narrow rail", `frontend/src/lib/deskNest.js`, tests `frontend/src/styles/headerRail.test.js`):

- **Rail:** `--rail-w: 84px` at every desktop and tablet width (no wide/collapsed switch).
  White background (`--surface`), `1px` right border in `--line`, `position: sticky`, full
  height. Padding `12px 4px`, `8px` gap.
- **Rail item:** a 76 px wide button, icon (20 px, outline, stroke 1.8) stacked above a
  **12 px, 600** label, `nowrap` with ellipsis, min 44 × 44 px hit area, 10 px radius.
  Idle: `--muted`. Hover: 5% ink tint. **Active: `--brand-soft` tile with `--brand-ink` icon
  and label** (TrekTrack's soft-blue tile, in our green). `aria-current="page"` on the active
  item; a page under a nest parent (Packages under Money) lights its parent.
- **Badges:** a small dot on the icon plus the count in the accessible name ("Sign-Offs, 9
  waiting"), not a number pill that would widen the rail. The count shows in the bell and on
  the page.
- **Top of rail:** the app icon only (`brand/icon.svg`, 40 px), which links to Today. No
  wordmark in the rail.
- **Rail foot** (pinned to the bottom): Help, then the account avatar (initials on
  `--brand-soft`) that opens the account menu: name, role label, school switcher (2+ schools),
  theme Auto/Light/Dark, sign out.
- **Top bar** (white, 56 px): school name on the left (dropdown only with 2+ schools), search
  box in the middle that opens the palette, the Needs Attention bell on the right.
- **Page header:** title, one-line subtitle, primary button on the right, and the **nest
  tabs** row underneath for rail items with several pages (Schedule, Students, Money, Cars).
  Tabs are real `role="tab"` buttons with arrow-key movement, like TrekTrack's.
- **Under 768 px** the rail is replaced by the phone dock (§2 Phone Dock).
- The brand green lives in the app icon, the active tile, primary buttons, links and the
  focus ring, so the white rail still reads as LicenseLogger.

## 4. Pages

### Today (`/`)

- **Header:** greeting is dropped. Title "Today", subtitle "Thursday, Dec 17 · 8 lessons · 3 need
  you". Primary button: "Book lesson".
- **Count cards** (one row of four): Lessons Today, Waiting on School, Waiting on Family,
  Outstanding (money roles only). Each links to the page that clears it. Counts come from
  `attention_counts`, the same source as the bell and menu badges.
- **Needs Attention** (left, 2/3 width): one row per problem, newest first, max 8, "See all".
  Kinds: drive waiting for sign-off (grouped per student when more than 3), booking request,
  lesson starting in 15 min with no car, lesson ended but not marked, instructor license
  expiring in 30 days, car inspection or registration due in 30 days, invoice overdue (money
  roles only), student near a state milestone (e.g. "Maya has 2 h left"). Each row: icon,
  sentence, time, one button.
- **Today's Lessons** (right, 1/3): compact timeline 7am to 9pm with a "now" line, each lesson a
  chip (time, student, instructor color dot). Click opens the lesson panel. "Open schedule" link.
- **Setup checklist** for new schools (hides when done): invite staff, pin your lot, add a car,
  price a package, connect QuickBooks (optional).
- No calendar grid and no map here (they're on Schedule).

### Schedule (`/schedule`)

- **Tabs:** Calendar · Requests (badge) · Availability.
- **Calendar tab:** one toolbar row: `[Today] [‹] Dec 14 – 20 [›]   Day | Week | Month   Instructor ▾  Car ▾   [Map]`.
  - Day view: instructor lanes (one column per instructor, their color).
  - Week view: time grid with lessons colored by instructor; blocked time hatched grey with
    "Blocked" and its reason, never as a student.
  - Month view: dots per day with a count.
  - **Map** is a toggle that splits the view (calendar left, map right) and highlights the pin
    of the hovered lesson. Off by default on phones.
  - Click an empty slot: "Book lesson" or "Block time". Drag a lesson to move it (asks to
    confirm, checks conflicts on the server).
- **Lesson panel** (side): student with hours progress bar, instructor, car, meeting point
  (Lot or Pickup address), notes. Actions: Mark taught (primary), No-show, Cancel, Reassign,
  Open student. Status changes work offline and sync later (keeps today's offline queue).
- **Requests tab:** table of booking requests (from families), each with Accept (primary) and
  Decline (asks for a reason).
- **Availability tab:** slot templates as cards per instructor: days, window, length, car,
  lot. Add, edit, pause.

### Students (`/students`)

- **Tabs:** Enrolled · Join Requests · Former.
- **Filter bar:** search, instructor, status (Active, Ready for test, Graduated), "Has drives
  waiting".
- **Table:** Student · Instructor · Progress (bar plus "21 of 30 h", night as a second thin
  bar) · Waiting (pill "2 to sign") · Last drive · row menu. Column headers Title Case.
- **Phone:** each student is a card: name, progress bar, "2 to sign" pill.
- **Primary button:** "Add student". Secondary: "Link app student" (in a split button).
- **Student page** (`/students/:id`): header with name, state, permit date, instructor, status
  pill and actions (Export state log, Message family, Release). Tabs:
  - **Overview:** progress by the state's rules (each requirement as a bar with "still
    needed"), skills checklist, next lesson, join code card.
  - **Drives:** list with filters (waiting, signed, rejected); sign/reject/void here too.
  - **Lessons:** past and upcoming lessons, book another.
  - **Billing:** package, hours left, invoices, payments (money roles only).
  - **Family:** linked family members, invite family, supervisors.
  - **Documents:** state log PDF, hours report, CSV, state resources and official form links.

### Sign-Offs (`/sign-offs`)

- **Filter chips:** Waiting on school (lesson drives) · Waiting on family (practice drives) · All.
- **Table:** Student · When · Type · Route · Time · Night · Miles · action. Lesson drives get
  "Sign" (primary) plus Reject and Void in the row menu. Practice drives show "Family signs"
  and a "Remind family" button.
- **Bulk:** select several lesson drives, "Sign selected".
- **Phone:** cards with the action button visible (fixes U03).

### Money

- **Invoices & Payments:** filter chips Open · Paid · All (the header tabs are Invoices · Packages · Instructor Pay). Columns: Invoice · Student · Date · Status
  (labels: Open, Partly paid, Paid, Void) · Total · Balance · "Record payment". Totals strip on
  top: Outstanding, Collected this month. Amounts from cents via `formatCents`.
- **Packages:** catalog cards (name, lesson type label, hours, price); Add package; deactivate
  in the row menu.
- **Instructor Pay:** period picker (This week, Last week, This month, Custom), table per
  instructor (lessons, hours, rate, amount), total row, CSV export.

### School

- **Staff:** table (name, role label, license expiry with "Expires in 12 days" warning, rate
  for money roles, color dot), Invite staff (primary), pending invites as a list under the
  table.
- **Cars & Lots:** tabs Cars · Lots. Cars table with due dates that turn amber at 30 days and
  red when past. Lots with a small map and an address search through our own geocoding proxy.
- **Settings:** left sub-menu: School Profile · Booking Rules · Lesson Types · Integrations
  (QuickBooks connect, status, Sync now) · Notifications · Danger Zone (leave or delete).

## 5. Search and Detail Panel

- **⌘K / Ctrl-K** or the top bar box opens the palette. It searches students (name, join code,
  parent email), staff, cars, and pages ("go to Instructor Pay"). Results open the detail
  panel or the page.
- The **detail panel** slides in from the right (480 px; full screen on phones), keeps its own
  URL (`?panel=student:<id>`) so it survives reload and back.

## 6. Visual System

### Color tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--brand` | `#006B3F` | `#006B3F` | Primary buttons, focus ring, app icon |
| `--brand-hover` | `#00552F` | `#0A7F4D` | Primary hover |
| `--brand-ink` | `#006B3F` | `#5FD39B` | Links, green text, active rail icon and label |
| `--brand-soft` | `#E6F2EC` | `#0E2A1E` | Active rail tile, selected rows, soft pills |
| `--on-brand` | `#FFFFFF` | `#FFFFFF` | Text on green |
| `--bg` | `#F4F7F5` | `#0B1210` | Page background |
| `--surface` | `#FFFFFF` | `#121B18` | Cards, panels |
| `--ink` | `#0F1B17` | `#E8EFEC` | Body text |
| `--muted` | `#55625C` | `#A3B3AC` | Secondary text |
| `--line` | `#DCE5E0` | `#22302B` | Borders |
| `--ok` / `--ok-soft` | `#0B7A45` / `#DDF3E7` | `#6FDCA5` / `#0F3323` | Signed, paid, met |
| `--warn` / `--warn-soft` | `#9A5B00` / `#FFF1D6` | `#F5C063` / `#3A2A0A` | Waiting, due soon |
| `--bad` / `--bad-soft` | `#B42318` / `#FDE7E5` | `#FF8A80` / `#3B1311` | Rejected, overdue, expired |
| `--info` / `--info-soft` | `#1D5FAF` / `#E3EEFB` | `#8DB8F0` / `#10233D` | Booked, requested |

Every text/background pair must pass WCAG AA (4.5:1 for text, 3:1 for large text and UI
edges). White on `--brand` is 6.6:1, so green buttons with white text and green text on white both pass. Each soft pill pair in the table is 4.6:1 or better.

### Instructor colors

Eight fixed lane colors that pass 3:1 against white, chosen so none look like a status
(no pure red or amber): `#006B3F`, `#1D5FAF`, `#7A3FB8`, `#B0477A`, `#0F7C8C`, `#6B6B00`,
`#A1532B`, `#3E4C9A`.

### Type

- **Poppins** (600, 700) for page titles, card titles and the wordmark. Self-host the woff2
  files (no Google Fonts call), `font-display: swap`.
- **Geist** (already bundled) for body, tables and inputs; **Geist Mono** for codes like
  `LL-3QY` and plates.
- Scale: page title 24/32, card title 16/24, body 14/20, small 12/16. Numbers in tables use
  tabular figures.

### Components (page kit)

PageHeader · Card · DataTable (becomes cards under 720 px) · Toolbar · Tabs · FilterChips ·
StatusPill (label from `labels.ts`, color from status) · ProgressBar (with "still needed") ·
SidePanel · ConfirmDialog · Toast · EmptyState · LoadingState (skeleton rows) · ErrorState
(with Retry) · NoAccess · InfoTip · NoticeBanner · SplitButton · Avatar (initials, instructor
color) · Kbd.

Buttons: primary (green fill, white text), secondary (white, green border and text, like the
brand sheet's "Sign off"), ghost, danger. Pills: like the brand sheet's "Verified", dot plus
label, green border.

### Logo use

- Rail: the app icon only (`public/brand/icon.svg`, 40 px) at the top.
- `logo-on-green.svg` is for green banners, the website and emails, not the rail.
- Sign-in, family shell and emails: `logo-on-light.svg` on white.
- Favicon `favicon.svg` plus `icon-32.png`; PWA icons `icon-192/512.png` and maskable
  versions; Apple touch `icon-180.png`. Manifest `theme_color` and `background_color`
  `#006B3F` / `#FFFFFF`.

## 7. Labels for Database Codes

| Code | Label |
|---|---|
| `btw` | Behind the wheel |
| `observation` | Observation |
| `road_test` | Road test |
| `other` | Other lesson |
| `practice` / `lesson` (drives) | Practice drive / Lesson drive |
| `blocked` | Blocked time |
| `lot` | Meet at lot |
| `pickup` | Pickup |
| `booked` / `in_lesson` / `taught` / `no_show` / `cancelled` | Booked / In lesson / Taught / No-show / Cancelled |
| `pending` / `accepted` / `declined` / `cancelled` (requests) | Requested / Accepted / Declined / Cancelled |
| `in_progress` / `pending` / `signed` / `rejected` / `voided` (drives) | Driving now / Waiting / Signed / Rejected / Voided |
| `draft` / `open` / `partially_paid` / `paid` / `void` (invoices) | Draft / Open / Partly paid / Paid / Void |
| `owner` / `admin` / `front_desk` / `instructor` | Owner / Admin / Front desk / Instructor |
| `on_device` / `family_account` / `instructor` (sign methods) | On student's phone / Family account / Instructor |
| `instructor` / `student` / `either` (who starts a lesson drive) | The instructor / The student / Either one |

The builder adds any code found in the database's check constraints that isn't listed here,
and a test fails if a status or kind in `database.types.ts` has no label.
