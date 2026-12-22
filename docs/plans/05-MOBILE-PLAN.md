# LicenseLogger Mobile App Plan (Grok Build Prompts)

Dec 22, 2026 · full-stack plan for the Flutter app (`apps/mobile`, `com.ultraforge.licenselogger`)
and its Supabase backend · approved by Frank on Dec 22, 2026 · source: the approved
"LicenseLogger Full-Stack Mobile App Plan" page

## How to Run This Plan

1. Run one brief per fresh session, in order, with `fresh-session-queue.sh --plan docs/plans/05-MOBILE-PLAN.md`.
   M01 to M06 can build now. M07 waits for the three open pricing calls at the end of this file.
   M08 waits for M07.
2. Each brief is one branch and one PR, merged after an approved review. Until GitHub Actions
   billing resets on Dec 27, 2026, local checks count as green for merges, per Frank's Dec 22
   approval. Everything merged in that window gets the in-depth review and fix round on Dec 27.
3. Builders never deploy, never touch the live Supabase project, and never upload to app stores.
   Deploys and store uploads happen only after Frank types "push" or gives his OK.

### Decisions already made (locked Dec 22, 2026)

| Topic | Decision | Status on main |
|---|---|---|
| 15 mph rule and mileage | Gone. Every drive credits full clock time; miles are saved and never change hours. Auto-track keeps ~9 mph start and ~3.4 mph stop only to detect start and stop. | Done on the server (B10, #30) and in the app (`hour_credit.dart`). The phone PDF export (`log_pdf.dart`) still has no miles: M01. |
| v1 audience | Students and parents/family in one Flutter app (`apps/mobile`, `com.ultraforge.licenselogger`), matching `/family`. No instructor role in v1. | To build. Unused Instructor/Permit toggle removed in M03. |
| Sign-in and school linking | Email/password, Sign in with Apple, Google Sign-In. Join with a 6-character school code, or start independent and link later with history carried over. | Server RPCs exist: `claim_student_profile`, `create_independent_student`, `join_school_with_code`. App screens: M03. |
| Drive sign-off | Either on-device supervisor initials (`sign_drive`, `on_device`) or family-account approval (`sign_drive`, `family_account`). Whichever comes first locks the drive. No instructor signing on practice drives. Frank (Dec 22): "either or, no need for both family and instructor signing." | `drive_signoffs` already allows `on_device`, `family_account` and `instructor`. Blocking instructor on practice drives is checked in M04. |
| Pending drives | Unsigned drives show Pending and do not count toward signed totals. | Matches server rules. App display: M04. |
| Skills | Tag skills trained at the end of a drive. | Server ready: `skill_catalog`, `skill_hides`, `drive_skills`, `set_drive_skills`, `student_skill_progress` (B10). Desk and `/family` show them (F16, #42). Phone picker: M04. |
| Local drive upload | Existing SharedPreferences drives upload automatically on first sign-in. | To build: M03, on top of the M02 outbox. |
| Pricing | Free while linked to an active driving school (`school_enrollments`). Paid subscription for independent families, checked on the server. | Nothing built yet. M07, after the open calls below. |
| Offline storage | SQLite plus an offline outbox queue, client-generated drive IDs, route chunk upload, pull-down sync. | Drives are in SharedPreferences today; `cloud_sync.dart` only reads drives. M02. |
| Push notifications | Pending sign-offs, sign-offs and rejections, family invites. | `device_push_tokens` table exists; `send-notifications` sends email and web push only. M06. |
| Edge Functions | Deploy `export-report`, `family-invite`, `geocode`, `send-notifications` and the QBO set. | All present in `supabase/functions`. Deploy is a push-time step listed in M08, after Frank types push. |
| Housekeeping and release | Delete `lesson_tracker.dart`, Flutter CI, Android release signing, iOS privacy manifest and Apple entitlement, Sentry, TestFlight and Play Internal Testing prep. | `lesson_tracker.dart` still present; CI has web, database, functions and screenshots jobs but no Flutter job; Android release builds use the debug key; no `PrivacyInfo.xcprivacy`. M01 and M08. |

**Earlier phone plans:** the Dec 18 phone plans (P01 to P14 and B11 to B15) were written but never
merged. This queue folds their still-needed backend pieces (B11 sync API, B12 supervisors, B13
account deletion, B14 native push) into the M slices, updated for the decisions above.

### Full-stack architecture

- **Flutter app:** one app for students and parents. Recording, skills, sign-off and family
  screens all read and write the same records the web uses.
- **Offline SQLite sync:** a drive is saved on the phone the moment it ends, even with no signal.
  The outbox uploads it later, and the drive's own ID means a retry never creates a duplicate.
  Pull-down refresh brings down changes made elsewhere.
- **Supabase:** Auth handles the three sign-in methods. Row-level security decides who can see
  which student. The app calls database functions (RPCs) such as `sign_drive` and
  `set_drive_skills` instead of writing tables directly, so the server enforces the rules.
  Edge Functions send reports, invites and notifications.
- **Subscriptions:** the stores take payment. The server checks the purchase and records the
  entitlement. Anyone linked to an active school is free automatically.
- **Web parity:** parents see the same students, hours, pending drives and skills in the app as
  on `/family`, and a signature made in either place shows in both.

### Kickoff text (placed at the top of every session)

```text
You are building LicenseLogger, a driving-school desk with a Flutter student and family app. Repo: fvarallo5/license-logger.
Read AGENTS.md at the repo root first; it wins over this prompt. Read docs/plans/05-MOBILE-PLAN.md
for the locked mobile decisions and docs/plans/02-DASHBOARD-UX-PLAN.md for the target design.
Work only on the prompt below, on its own branch from an up-to-date main.
Never touch the live Supabase project, never deploy, never merge, never upload to app stores. When done,
run every check in AGENTS.md §6 plus the Flutter checks (in apps/mobile: dart format --set-exit-if-changed .,
flutter analyze, flutter test) when apps/mobile changed, push your branch, open a PR, and print the
Review Print-Out from the end of docs/plans/05-MOBILE-PLAN.md, filled in, as your final message and as
the PR description.
```

## Build Order

| ID | Title | Risk | Waits for |
|---|---|---|---|
| M01 | Housekeeping, Flutter CI and Miles on the Phone PDF | Low | — |
| M02 | Offline SQLite Store, Outbox and Drive Sync | High | M01 |
| M03 | Sign-In, School Code, Independent Students and Local Drive Upload | High | M02 |
| M04 | Either/Or Drive Sign-Off and Skills at the End of a Drive | High | M03 |
| M05 | Family Mode and Web Parity | High | M04 |
| M06 | Push Notifications | Medium | M05 |
| M07 | Subscriptions for Independent Families | High | M06 + pricing calls |
| M08 | Release Readiness: Signing, Privacy, Crash Reports and Test Builds | Medium | M07 |

If a prompt's dependency isn't merged yet, Grok stops at the start and prints
"Blocked on M##" instead of inventing it.

---

## M01 Housekeeping, Flutter CI and Miles on the Phone PDF · branch `grok/m01-housekeeping`

Risk: Low
Waits for: —
Goal: Clean up the phone app and make every later PR prove the Flutter app still builds and passes tests.
Backend: None.
Mobile: Delete the unused `services/lesson_tracker.dart`. Add a Flutter job to `.github/workflows/ci.yml` (format check, `flutter analyze`, `flutter test`). Add a Miles column and a miles total to the phone's PDF export (`data/log_pdf.dart`). Leave the auto-track start (~9 mph) and stop (~3.4 mph) detection alone; they only decide when a drive starts and stops.
Done when:
- [ ] `lesson_tracker.dart` is gone and nothing imports it
- [ ] The Flutter CI job runs on every PR
- [ ] The exported PDF shows miles per drive and in total, with a test
- [ ] Phone checks pass (`dart format`, `flutter analyze`, `flutter test` in `apps/mobile`)

## M02 Offline SQLite Store, Outbox and Drive Sync · branch `grok/m02-offline-sync`

Risk: High
Waits for: M01
Goal: Drives are saved safely on the phone, upload when there's signal, and never upload twice.
Backend: Build the phone sync API from the unbuilt Dec 18 plan B11: `save_drive(p jsonb)` that accepts the phone's own drive ID and returns the same result if called again, `my_drives_since(...)` for pull-down sync, and `source = 'manual'` for drives entered by hand. Route points upload in pieces to the existing `drive_route_chunks`. Migration with dry-run file and pgTAP tests.
Mobile: Replace SharedPreferences drive storage with SQLite, keeping a one-time copy of the old data for M04. Add an outbox queue (TrekTrack pattern) that retries uploads. Every drive gets a client-generated UUID when it starts. Upload route chunks, then pull newer drives and sign-off changes on pull-down refresh.
Done when:
- [ ] A drive recorded offline uploads once signal returns, and a repeated upload creates no duplicate
- [ ] Pull-down brings down drives and status changes made on the web
- [ ] Tests cover offline, retry and duplicate cases

## M03 Sign-In, School Code, Independent Students and Local Drive Upload · branch `grok/m03-auth-linking`

Risk: High
Waits for: M02
Goal: Students and parents can sign in, join a school or start on their own, and keep the drives already on the phone.
Backend: Reuse `claim_student_profile`, `create_independent_student`, `join_school_with_code`, `my_students` and `redeem_family_invite`. Add `save_supervisor` / `my_supervisors` from the unbuilt plan B12 so on-device signing has a supervisor to name. Add `request_account_deletion()` and the `delete-account` function from B13, which the App Store requires.
Mobile: Email/password, Sign in with Apple and Google Sign-In. Join with a 6-character school code, or start as an independent student and link to a school later (history carries over). Remove the unused Instructor/Permit toggle. On first sign-in, upload existing local SharedPreferences drives automatically through the outbox. Add Delete Account under Me.
Done when:
- [ ] All three sign-in methods work on iOS and Android simulators
- [ ] Joining, starting independent and linking later all work, and linking keeps earlier drives
- [ ] Old local drives appear on the server once, without duplicates
- [ ] Delete Account under Me calls the account deletion path
- Note: Apple and Google providers are switched on in Supabase later, at push time.

## M04 Either/Or Drive Sign-Off and Skills at the End of a Drive · branch `grok/m04-signoff-skills`

Risk: High
Waits for: M03
Goal: A practice drive is signed once, by on-device initials or by a family account, and records the skills practiced.
Backend: Confirm with pgTAP that the first `sign_drive` call (method `on_device` or `family_account`) locks the drive and a second call is refused. Practice drives can't be signed with method `instructor`; if the server still allows that today, a new migration blocks it for practice drives only. Instructor sign-off stays on school lessons. Reuse `skill_catalog`, `skill_hides`, `set_drive_skills` and `student_skill_progress`.
Mobile: End-of-drive screen: pick skills trained, then either hand the phone to the supervisor for initials or send it to the family for approval. Show Pending until signed, and count only signed drives toward signed totals. Show who signed and how. Signed drives can't be edited.
Done when:
- [ ] Either path signs the drive; the other path then shows it as already signed and can't sign again
- [ ] Unsigned drives show Pending and are left out of signed totals
- [ ] Skills saved on the phone show on the desk and `/family`
- [ ] pgTAP: instructor method is refused on practice drives and still allowed on school lessons

## M05 Family Mode and Web Parity · branch `grok/m05-family-mode`

Risk: High
Waits for: M04
Goal: Parents can do in the app what they can do on the `/family` web page.
Backend: Reuse `family_pending_drives`, `sign_drive` (`family_account`), `reject_drive`, `create_family_invite`, `redeem_family_invite` and `my_upcoming_lessons` (from the unbuilt plan B14) if lessons are shown. No new tables expected.
Mobile: Family home: linked students, hours progress, pending drives to approve or reject, skills seen, upcoming lessons, and family invites. Match the `/family` sections from F12 (#38).
Done when:
- [ ] A parent signs in, sees the same students, hours and pending drives as on `/family`, approves or rejects a drive, and sends an invite
- [ ] Screenshots of each family screen, light and dark

## M06 Push Notifications · branch `grok/m06-push`

Risk: Medium
Waits for: M05
Goal: Phones hear about drives waiting for sign-off, sign-offs and rejections, and family invites.
Backend: From the unbuilt plan B14: `register_device_token` / `unregister_device_token` on `device_push_tokens`, notification preferences, and outbox events for the three notification types. `send-notifications` gains a phone sender (Firebase Cloud Messaging for iOS and Android, as B14 proposed); if its secret is missing, phone sends are skipped and logged, never failed.
Mobile: Ask for notification permission at a sensible moment, register and remove the device token on sign-in and sign-out, a notification settings screen, and tapping a notification opens the right drive or invite.
Done when:
- [ ] Each of the three events creates a phone notification in local tests
- [ ] Tapping it opens the right screen
- [ ] Turning a type off stops it

## M07 Subscriptions for Independent Families · branch `grok/m07-subscriptions`

Risk: High
Waits for: M06 + pricing calls
Goal: The app is free while linked to an active driving school, and a paid subscription covers independent families.
Backend: A subscription entitlement record per account, written only by the server after checking the store purchase (App Store Server API / Google Play Developer API, or RevenueCat webhooks, per the open call). An entitlement check the app calls that returns free whenever an active `school_enrollments` link exists. Forced RLS, pgTAP tests.
Mobile: Paywall for independent families only, purchase and restore, and the entitlement re-checked on launch and after linking or leaving a school. Linked students never see the paywall.
Done when:
- [ ] Store sandbox purchases unlock the app; a tampered or missing receipt doesn't
- [ ] Linking to an active school makes the account free right away; leaving the school brings the paywall back
- [ ] Starts only after the pricing calls below are answered

Open calls before M07 starts (do not start M07 until Frank answers all three):
- [ ] Price: monthly and annual price for independent families
- [ ] Free trial: whether there is one, and how long
- [ ] Purchase plumbing: RevenueCat, or direct StoreKit and Google Play Billing

None of these block M01 to M06. Status as of Dec 22, 2026: all three still open.

## M08 Release Readiness: Signing, Privacy, Crash Reports and Test Builds · branch `grok/m08-release-prep`

Risk: Medium
Waits for: M07
Goal: The app is ready to upload to TestFlight and Google Play Internal Testing.
Backend: None in code. Write the push runbook list: deploy `export-report`, `family-invite`, `geocode`, `send-notifications`, the QBO set and `delete-account`; turn on Apple and Google sign-in; add the push secret. Deploys happen only after Frank types push.
Mobile: Android release signing from a gitignored keystore (today release builds use the debug key). iOS `PrivacyInfo.xcprivacy` and the Sign in with Apple entitlement. Sentry crash reporting with no location or personal data in reports. Store listing text, screenshots and review notes in `store/`.
Done when:
- [ ] Signed Android release and iOS archive builds succeed locally
- [ ] Privacy manifest and entitlement are in place
- [ ] A test crash reaches Sentry
- [ ] Nothing is uploaded; uploads to TestFlight and Play Internal Testing wait for Frank's OK

## Review Print-Out (Grok fills this in at the end of every prompt)

```text
LICENSELOGGER REVIEW PRINT-OUT
Prompt: M## <title>            Branch: grok/m##-<slug>        PR: #<number>
Commit: <short sha>            Base main: <short sha>          Round: 1 | 2 | 3

1. WHAT CHANGED (one line per file, grouped)
   added:    <path> — <why>
   changed:  <path> — <why>
   deleted:  <path> — <why>

2. ACCEPTANCE CHECKS (copy each box from the prompt, then the evidence)
   [x] <check> — <command output line, test name, or screenshot file name>
   [ ] <check> — NOT MET: <why>

3. CHECK RESULTS (paste the last lines of each)
   flutter analyze / flutter test: <pass/fail + test count, or "not touched">
   npm run ci:            <pass/fail + test count, or "not touched">
   supabase test db:      <pass/fail + count, or "not touched">
   deno test:             <pass/fail, or "not touched">
   CI on PR:              <green/red + link, or local checks result>

4. SCREENSHOTS (file names attached to the PR)

5. DEVIATIONS FROM THE PROMPT (and why)

6. DECISIONS FOR FRANK (product, pricing, legal, account; each with the option taken)

7. FOLLOW-UPS (ideas not built)

8. KNOWN ISSUES (anything you saw break or couldn't test)
```
