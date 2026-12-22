// Local-stack Sign-Offs check: sign, reject, void, bulk sign, instructor has no Void, screenshots.
// The desk must already be running against `supabase start` (not demo mode).
// Usage: BASE_URL=http://127.0.0.1:5196 DB_CONTAINER=supabase_db_license-logger-f08 node e2e/signoffs.local.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://127.0.0.1:5196";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// Default: the container for this worktree's project_id in supabase/config.toml.
const projectId = readFileSync(new URL("../../../supabase/config.toml", import.meta.url), "utf8").match(/^project_id = "(.+)"/m)?.[1];
const db = process.env.DB_CONTAINER || `supabase_db_${projectId}`;
const shots = process.env.SHOTS || "screenshots/f08";

function log(step) {
  console.log(`PASS ${step}`);
}

function sql(query) {
  return execFileSync("docker", ["exec", db, "psql", "-U", "postgres", "-At", "-c", query], { encoding: "utf8" }).trim();
}

function statusOf(id) {
  return sql(`select status from public.drives where id = '${id}'`);
}

// Six extra pending lesson drives for Casey, with known ids.
const stamp = Date.now();
const makeIds = (run) =>
  Array.from({ length: 6 }, (_, i) => `7f000000-0000-4000-8000-${(stamp + run * 10 + i).toString(16).padStart(12, "0")}`);
let ids = makeIds(0);
function cleanDrives() {
  try {
    sql(`delete from public.drives where id::text like '7f000000-%'`);
  } catch {
    // Signed drives are locked and cannot be deleted. Park them out of the queue instead.
    sql(`update public.drives set status = 'voided', void_reason = 'e2e cleanup' where id::text like '7f000000-%' and status = 'pending'`);
  }
}

function seedDrives(run = 0) {
  ids = makeIds(run);
  cleanDrives();
  const rows = ids
    .map(
      (id, i) =>
        `('${id}', '20000000-0000-4000-8000-000000000007', 'lesson', 'instructor', 'pending', now() - interval '${i + 5} hours', now() - interval '${i + 4} hours', 'America/Chicago', 60, 0, ${5 + i}.0, '00000000-0000-4000-8000-000000000002')`,
    )
    .join(",");
  sql(
    `insert into public.drives (id, student_id, kind, source, status, started_at, ended_at, tz, duration_minutes, night_minutes, distance_miles, created_by) values ${rows}`,
  );
}

async function signIn(page, email, landing) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.goto(`${origin}${landing}`, { waitUntil: "domcontentloaded" });
    await page.locator("#email").waitFor();
    await page.locator("#email").fill(email);
    await page.locator("#pw").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    const ok = await page
      .getByRole("heading", { level: 1, name: "Sign-Offs" })
      .waitFor({ timeout: 90000 })
      .then(() => true)
      .catch(() => false);
    if (ok) return;
  }
  throw new Error(`sign-in failed for ${email}`);
}

async function openRowMenu(page, item) {
  await page
    .getByRole("button", { name: /^Actions for/ })
    .first()
    .click();
  return page.getByRole("menuitem", { name: item });
}

async function main() {
  mkdirSync(shots, { recursive: true });
  seedDrives();
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(90000);
  const page = await ctx.newPage();
  await signIn(page, "owner@greenlight.example", "/sign-offs");
  log("owner opened Sign-Offs");
  await page.getByRole("button", { name: "Sign", exact: true }).first().waitFor();
  await page.screenshot({ path: `${shots}/signoffs-desktop.png`, fullPage: true });

  const statusCounts = () =>
    Object.fromEntries(
      sql("select status, count(*) from public.drives group by 1")
        .split("\n")
        .filter(Boolean)
        .map((l) => l.split("|")),
    );
  const start = statusCounts();
  const before = await page.getByRole("button", { name: "Sign", exact: true }).count();
  await page.getByRole("button", { name: "Sign", exact: true }).first().click();
  const signDialog = page.getByRole("dialog", { name: "Sign This Lesson" });
  await signDialog.getByRole("button", { name: "Sign drive" }).click();
  await page.getByText("Lesson signed.").waitFor();
  await page.waitForFunction((n) => document.querySelectorAll("tbody tr").length === n, before - 1);
  log("sign removes the drive from the list");

  // Reject (reason of 3+ characters).
  await (await openRowMenu(page, "Reject")).click();
  const reject = page.getByRole("dialog", { name: "Reject This Drive" });
  const rejectBtn = reject.getByRole("button", { name: "Reject drive" });
  if (!(await rejectBtn.isDisabled())) throw new Error("reject enabled without a reason");
  await reject.getByLabel(/Reason/).fill("ab");
  if (!(await rejectBtn.isDisabled())) throw new Error("reject enabled with 2 characters");
  await reject.getByLabel(/Reason/).fill("Wrong route");
  await rejectBtn.click();
  await page.getByText(/Drive rejected/).waitFor();
  log("reject needs 3+ characters and removes the drive");

  // Void.
  await (await openRowMenu(page, "Void")).click();
  const voidDialog = page.getByRole("dialog", { name: "Void This Drive" });
  await voidDialog.getByLabel(/Reason/).fill("Duplicate entry");
  await voidDialog.getByRole("button", { name: "Void drive" }).click();
  await page.getByText(/Drive voided/).waitFor();
  log("void removes the drive");

  // The queue also holds seed drives, so compare totals across all drives.
  const after = statusCounts();
  for (const s of ["signed", "rejected", "voided"]) {
    if (Number(after[s] || 0) - Number(start[s] || 0) !== 1)
      throw new Error(`expected one new ${s} drive: ${JSON.stringify({ start, after })}`);
  }
  log("database shows one signed, one rejected, one voided");

  // Bulk sign what is left of the seeded lessons.
  await page.getByRole("checkbox", { name: "Select all" }).check();
  const selected = await page.getByRole("button", { name: /^Sign selected/ }).innerText();
  await page.screenshot({ path: `${shots}/signoffs-bulk.png`, fullPage: true });
  await page.getByRole("button", { name: /^Sign selected/ }).click();
  await page.getByText(/^Signed \d+ of \d+ lessons\.$/).waitFor();
  const left = sql(`select count(*) from public.drives where id::text like '7f000000-%' and status = 'pending'`);
  if (left !== "0") throw new Error(`${left} lesson drives still pending after bulk sign (${selected})`);
  log(`bulk sign cleared the queue (${selected})`);
  await page.screenshot({ path: `${shots}/signoffs-done.png`, fullPage: true });

  // Waiting on family shows Remind family on practice drives.
  await page.getByRole("button", { name: "Waiting on family" }).click();
  await page.getByText("Family signs").first().waitFor();
  await page.screenshot({ path: `${shots}/signoffs-family.png`, fullPage: true });
  log("Waiting on family lists practice drives");

  // Phone card with the action visible.
  seedDrives(1);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  phone.setDefaultTimeout(90000);
  const mobile = await phone.newPage();
  await signIn(mobile, "owner@greenlight.example", "/sign-offs");
  await mobile.getByRole("button", { name: "Sign", exact: true }).first().waitFor();
  await mobile.screenshot({ path: `${shots}/signoffs-phone.png`, fullPage: true });
  log("phone card shows the Sign button without opening a menu");

  // An instructor cannot see Void.
  const inst = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  inst.setDefaultTimeout(90000);
  const ip = await inst.newPage();
  await signIn(ip, "jordan@greenlight.example", "/sign-offs");
  await ip
    .getByRole("button", { name: /^Actions for/ })
    .first()
    .click();
  await ip.getByRole("menuitem", { name: "Reject" }).waitFor();
  if ((await ip.getByRole("menuitem", { name: "Void" }).count()) !== 0) throw new Error("instructor can see Void");
  log("instructor menu has Reject but no Void");

  cleanDrives();
  await browser.close();
}

main().catch((e) => {
  console.error(`FAIL ${e.message}`);
  process.exit(1);
});
