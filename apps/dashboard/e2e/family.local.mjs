// Local-stack family check (F12): Pat (family, no school role) lands on /family, signs the newest
// pending practice drive, the drive shows Signed in the desk, and /students shows No Access.
// Signing locks the drive, so run it right after `supabase db reset`.
// The desk must be running against `supabase start` (not demo mode).
// Usage: BASE_URL=http://127.0.0.1:5196 node e2e/family.local.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://127.0.0.1:5196";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const projectId = readFileSync(new URL("../../../supabase/config.toml", import.meta.url), "utf8").match(/^project_id = "(.+)"/m)?.[1];
const db = process.env.DB_CONTAINER || `supabase_db_${projectId}`;
const shots = process.env.SHOTS || "screenshots/f12";
const QUINN = "20000000-0000-4000-8000-000000000006";

const log = (step) => console.log(`PASS ${step}`);
const sql = (query) => execFileSync("docker", ["exec", db, "psql", "-U", "postgres", "-At", "-c", query], { encoding: "utf8" }).trim();

async function signIn(page, email, path, heading) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
    await page.locator("#email").waitFor();
    await page.locator("#email").fill(email);
    await page.locator("#pw").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    const ok = await page
      .getByRole("heading", { level: 1, name: heading })
      .waitFor({ timeout: 90000 })
      .then(() => true)
      .catch(() => false);
    if (ok) return;
  }
  throw new Error(`sign-in failed for ${email}`);
}

async function main() {
  mkdirSync(shots, { recursive: true });
  const driveId = sql(
    `select id from public.drives where student_id = '${QUINN}' and status = 'pending' and kind = 'practice' order by started_at desc, id desc limit 1`,
  );
  if (!driveId) throw new Error("no pending practice drive for Quinn: run supabase db reset first");

  const browser = await chromium.launch({ executablePath: chrome, headless: true });

  // Family, desktop.
  const fam = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  fam.setDefaultTimeout(90000);
  const page = await fam.newPage();
  await signIn(page, "pat@family.example", "/", "Hours");
  if (new URL(page.url()).pathname !== "/family") throw new Error(`family landed on ${page.url()}`);
  if (await page.getByRole("navigation", { name: "Main" }).count()) throw new Error("family sees the school menu");
  log("family user lands on /family with no school menu");
  await page.screenshot({ path: `${shots}/family-hours-desktop.png`, fullPage: true });

  await page.getByRole("navigation", { name: "Family pages" }).getByRole("link", { name: "Sign Drives" }).click();
  await page.getByRole("heading", { level: 1, name: "Sign Drives" }).waitFor();
  const list = page.getByRole("list", { name: "Practice drives waiting for you" });
  await list.waitFor();
  const before = await list.getByRole("listitem").count();
  await page.screenshot({ path: `${shots}/family-sign-desktop.png`, fullPage: true });
  await list
    .getByRole("button", { name: /^Sign practice drive/ })
    .first()
    .click();
  const dialog = page.getByRole("alertdialog", { name: "Sign This Practice Drive?" });
  await dialog.waitFor();
  await page.screenshot({ path: `${shots}/family-sign-confirm-desktop.png` });
  await dialog.getByRole("button", { name: "Sign drive" }).click();
  await page.getByText("Practice drive signed.").waitFor();
  await page.waitForFunction(
    (n) => document.querySelectorAll('[aria-label="Practice drives waiting for you"] > li').length === n,
    before - 1,
  );
  const row = sql(
    `select d.status || '|' || s.method from public.drives d join public.drive_signoffs s on s.drive_id = d.id where d.id = '${driveId}'`,
  );
  if (row !== "signed|family_account") throw new Error(`drive ${driveId} is ${row}`);
  log("family signs a pending practice drive (status signed, method family_account)");

  // NoAccess on a desk page.
  await page.goto(`${origin}/students`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "No Access" }).waitFor();
  await page.screenshot({ path: `${shots}/family-students-noaccess.png`, fullPage: true });
  log("family user opening /students gets No Access");

  // Lessons, Billing, Documents render.
  for (const [path, heading, file] of [
    ["/family/lessons", "Lessons", "family-lessons-desktop.png"],
    ["/family/billing", "Billing", "family-billing-desktop.png"],
    ["/family/documents", "Documents", "family-documents-desktop.png"],
  ]) {
    await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { level: 1, name: heading }).waitFor();
    await page.screenshot({ path: `${shots}/${file}`, fullPage: true });
  }
  log("Lessons, Billing and Documents open");
  await fam.close();

  // Family, phone.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  phone.setDefaultTimeout(90000);
  const mobile = await phone.newPage();
  await signIn(mobile, "pat@family.example", "/family", "Hours");
  const dock = mobile.getByRole("navigation", { name: "Family pages, phone" });
  await dock.waitFor();
  await mobile.screenshot({ path: `${shots}/family-hours-phone.png`, fullPage: true });
  await dock.getByRole("link", { name: "Sign Drives" }).click();
  await mobile.getByRole("heading", { level: 1, name: "Sign Drives" }).waitFor();
  await mobile.screenshot({ path: `${shots}/family-sign-phone.png`, fullPage: true });
  await dock.getByRole("button", { name: "More" }).click();
  await mobile.getByRole("dialog", { name: "More" }).waitFor();
  await mobile.screenshot({ path: `${shots}/family-more-phone.png` });
  log("phone dock and More sheet");
  await phone.close();

  // Desk: the owner sees the drive as Signed on Quinn's page.
  const desk = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  desk.setDefaultTimeout(90000);
  const owner = await desk.newPage();
  await signIn(owner, "owner@greenlight.example", "/", "Today");
  await owner.goto(`${origin}/students/${QUINN}`, { waitUntil: "domcontentloaded" });
  await owner.getByRole("tab", { name: "Drives" }).click();
  await owner.getByRole("tabpanel").getByText("Signed", { exact: true }).first().waitFor();
  await owner.screenshot({ path: `${shots}/desk-quinn-drive-signed.png`, fullPage: true });
  log("the drive shows Signed in the desk");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
