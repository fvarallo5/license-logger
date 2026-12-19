# LicenseLogger

Driving-school hours and desk. UltraForge LLC.

| | |
|---|---|
| Product | LicenseLogger |
| Domain | [licenselogger.com](https://licenselogger.com) |
| Desk PWA | [app.licenselogger.com](https://app.licenselogger.com) |
| Supabase | `nqfjudwncistygsmcgrq` (us-east-2) |
| Phone bundle | `com.ultraforge.licenselogger` |

## Monorepo layout

```
apps/dashboard/     School desk (React + Vite PWA) — canonical signed-in UI
apps/mobile/        Flutter student / family app
supabase/           Migrations + Edge Functions
docs/               Launch plan, state rules, Cloudflare, migration map
scripts/            Local test helpers
```

The old sample desk (`web/`) has been removed. Use `apps/dashboard`.

## Quick start (desk)

```sh
cp apps/dashboard/.env.example apps/dashboard/.env.local
# set VITE_SUPABASE_PUBLISHABLE_KEY (anon / publishable only)
npm install
npm run dev          # Vite on the dashboard
npm run ci           # format + typecheck + lint + test + build
```

Never put `service_role` / `sb_secret_` in the dashboard. The app refuses to start if you do.

## Backend

Migrations and functions live under `supabase/`. **Production already has the schema applied** (see `docs/LIVE_MIGRATION_MAP.md`). Do not `db push` to prod without Frank typing `push` and comparing the map. Edge functions are not deployed yet.

## Check live parity

One command shows any difference between this repo's local database and live: functions, policies, columns, indexes, triggers, and row level security flags in `public`, `private`, and `storage`.

1. Frank exports live. Open the Supabase dashboard for project `license-logger`, then **SQL Editor**. Paste the whole file `supabase/manual/parity_fingerprint.sql`, run it, and choose **Download CSV**. Save the download as `plans/parity/live.csv`. The query only reads the catalog. It does not change live. The grid may show only the first page; Download CSV is the full result (about a thousand rows). Do not commit the file.

2. From the repo root, with the local stack running:

```sh
supabase start
scripts/parity.sh
```

The script writes `plans/parity/local.csv` and prints objects that are **added** (in local, not in live), **missing** (in live, not in local), or **changed** (same object, different definition).

## Hosting

Cloudflare Worker `license-logger` for the desk — `docs/CLOUDFLARE_WORKERS.md`.

## Standing rules

- Migrations go live only after Frank types `push`.
- Merges need Frank’s explicit okay.

## Git hooks

Once per clone, point Git at the hooks in this repo:

```sh
git config core.hooksPath .githooks
```

The pre-push hook refuses pushes to `main` and force pushes.
