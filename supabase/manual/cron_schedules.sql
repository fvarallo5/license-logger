-- NOT a migration. Do not apply this from a build session.
-- Run it once per environment, in the SQL Editor, only after Frank types "push".
--
-- Push Runbook order (docs/plans/04-BACKEND-PLAN.md). This file is the last
-- part of step 6. Do the earlier steps first, in this order:
--   1. B02 parity check. Confirm only the merged migration differs.
--   2. For B01, apply that migration as a check, then confirm parity again.
--   3. Apply the other merged migrations one at a time. Review each dry-run
--      file first. Record each one in docs/LIVE_MIGRATION_MAP.md.
--   4. Deploy edge functions, in this order: geocode, export-report,
--      family-invite, send-notifications, then the five qbo-* functions once
--      QuickBooks production keys exist.
--   5. Set secrets: LL_ALLOWED_ORIGINS, LL_APP_LINK, CRON_SECRET, RESEND_API_KEY,
--      and the QuickBooks client id, secret, and webhook verifier.
--      LL_APP_LINK for production is https://app.licenselogger.com.
--   6. Frank, in the dashboard: Auth → Leaked password protection on.
--      Database → Extensions → pg_cron and pg_net on.
--      Then run this file from top to bottom, once:
--        a. Create pg_cron and pg_net if the toggles did not already.
--        b. Store the project URL and CRON_SECRET in Vault (the two
--           vault.create_secret lines). Replace each <...> placeholder in the
--           editor. Do not write the secret back into this file.
--        c. Create private.call_function. It reads those two Vault secrets.
--        d. Unschedule ll-send-notifications, ll-qbo-sync, ll-qbo-refresh,
--           and ll-housekeeping if they already exist.
--        e. Schedule those four jobs, in that order.
--   7. Deploy the desk (runbook step 7). That step does not use this file.
--
-- Every job calls private.call_function. That function reads ll_project_url
-- and ll_cron_secret from Vault. No job has a URL or a secret in its command.
-- Re-running this file replaces the four schedules. The two vault.create_secret
-- lines are for the first run; a second run needs the secrets updated in Vault
-- instead of inserted again.

-- Background jobs. NOT a migration.
-- Replace the two <...> placeholders in the SQL Editor before running.
-- They are stored in Vault, not in this file or in cron.job.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 1) Store the project URL and the same CRON_SECRET you set with `supabase secrets set`.
select vault.create_secret('https://<project-ref>.supabase.co', 'll_project_url', 'LicenseLogger cron target');
select vault.create_secret('<same value as the CRON_SECRET function secret>', 'll_cron_secret', 'LicenseLogger cron auth');

-- 2) Helper that calls one of our functions with the secret header.
create or replace function private.call_function(p_name text, p_query text default '')
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'll_project_url')
           || '/functions/v1/' || p_name || p_query,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'll_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
$$;
revoke all on function private.call_function(text, text) from public, anon, authenticated;

-- 3) Schedules (re-running this file replaces them).
select cron.unschedule(jobname) from cron.job
 where jobname in ('ll-send-notifications', 'll-qbo-sync', 'll-qbo-refresh', 'll-housekeeping');

select cron.schedule('ll-send-notifications', '* * * * *',    $$ select private.call_function('send-notifications') $$);
select cron.schedule('ll-qbo-sync',           '* * * * *',    $$ select private.call_function('qbo-sync') $$);
select cron.schedule('ll-qbo-refresh',        '*/30 * * * *', $$ select private.call_function('qbo-refresh') $$);
select cron.schedule('ll-housekeeping',       '15 8 * * *',   $$ select private.call_function('send-notifications', '?housekeeping=1') $$);

-- Check: select jobname, schedule, active from cron.job;
--        select status, return_message, start_time from cron.job_run_details order by start_time desc limit 20;
