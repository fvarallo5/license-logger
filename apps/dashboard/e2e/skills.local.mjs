// Local-stack skills check: mark taught with two skills, see them on Sign-Offs and the student
// page, then prove a signed drive hides the picker and the RPC refuses another save.
// The desk must already be running against `supabase start` (not demo mode).
// Usage: BASE_URL=http://127.0.0.1:5196 node e2e/skills.local.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://127.0.0.1:5196";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const projectId = readFileSync(new URL("../../../supabase/config.toml", import.meta.url), "utf8").match(/^project_id = "(.+)"/m)?.[1];
const db = process.env.DB_CONTAINER || `supabase_db_${projectId}`;
const shots = process.env.SHOTS || "screenshots/f16";
const jordan = "00000000-0000-4000-8000-000000000002";
const casey = "20000000-0000-4000-8000-000000000007";

function log(step) {
  console.log(`PASS ${step}`);
}

function sql(query) {
  return execFileSync("docker", ["exec", db, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-At", "-c", query], {
    encoding: "utf8",
  }).trim();
}

async function signIn(page, landing) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.goto(`${origin}${landing}`, { waitUntil: "domcontentloaded" });
    await page.locator("#email").waitFor();
    await page.locator("#email").fill("jordan@greenlight.example");
    await page.locator("#pw").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    const left = await page
      .locator("#email")
      .waitFor({ state: "detached", timeout: 25000 })
      .then(() => true)
      .catch(() => false);
    if (left) return;
  }
  throw new Error("sign-in failed for jordan@greenlight.example");
}

async function openMarkableCasey(page) {
  const buttons = page.getByRole("button", { name: /Casey Nguyen/ });
  await buttons.first().waitFor({ timeout: 20000 });
  const count = await buttons.count();
  for (let index = 0; index < count; index += 1) {
    await buttons.nth(index).click();
    const panel = page.locator(".kit-panel");
    const mark = panel.getByRole("button", { name: "Mark taught" });
    const ready = await mark
      .waitFor({ timeout: 2500 })
      .then(() => true)
      .catch(() => false);
    if (ready) return panel;
    const close = panel.getByRole("button", { name: "Close" });
    if ((await close.count()) > 0) await close.click().catch(() => {});
  }
  throw new Error("no Casey lesson can be marked taught");
}

async function main() {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  desktop.setDefaultTimeout(90000);
  const page = await desktop.newPage();
  await signIn(page, "/schedule");
  await page.getByRole("heading", { level: 1, name: "Schedule" }).waitFor();
  const panel = await openMarkableCasey(page);
  await panel.getByRole("button", { name: "Mark taught" }).click();
  const picker = page.getByRole("dialog", { name: "Skills Practiced" });
  await picker.getByRole("button", { name: "Parallel parking" }).waitFor();
  await page.screenshot({ path: `${shots}/picker-desktop.png`, fullPage: true });
  await picker.getByRole("button", { name: "Parallel parking" }).click();
  await picker.getByRole("button", { name: "Lane changes" }).click();
  await picker.getByRole("button", { name: "Save" }).click();
  await picker.waitFor({ state: "hidden", timeout: 20000 });
  log("mark taught saved two skills");

  await page.goto(`${origin}/sign-offs`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Sign-Offs" }).waitFor();
  const row = page.locator("tr", { hasText: "Casey Nguyen" }).filter({ hasText: "Parallel parking" }).first();
  await row.waitFor({ timeout: 20000 });
  await row.getByText("Lane changes").waitFor();
  await page.screenshot({ path: `${shots}/signoffs-desktop.png`, fullPage: true });
  log("Sign-Offs shows the skill pills");

  await page.goto(`${origin}/students/${casey}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Skills Practiced" }).waitFor();
  await page.getByText("Parallel parking").first().waitFor();
  await page.getByText("Lane changes").first().waitFor();
  await page.screenshot({ path: `${shots}/student-desktop.png`, fullPage: true });
  log("student overview shows the skills");

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  phone.setDefaultTimeout(90000);
  const mobile = await phone.newPage();
  await signIn(mobile, "/schedule");
  await mobile.getByRole("heading", { level: 1, name: "Schedule" }).waitFor();
  const phonePanel = await openMarkableCasey(mobile);
  await phonePanel.getByRole("button", { name: "Mark taught" }).click();
  const phonePicker = mobile.getByRole("dialog", { name: "Skills Practiced" });
  await phonePicker.getByRole("button", { name: "Parallel parking" }).waitFor();
  await mobile.screenshot({ path: `${shots}/picker-phone.png`, fullPage: true });
  await mobile.keyboard.press("Escape");
  await phonePicker.waitFor({ state: "hidden" });
  log("phone picker screenshot");

  await mobile.goto(`${origin}/sign-offs`, { waitUntil: "domcontentloaded" });
  await mobile.getByRole("heading", { level: 1, name: "Sign-Offs" }).waitFor();
  await mobile.getByText("Parallel parking").first().waitFor();
  await mobile.screenshot({ path: `${shots}/signoffs-phone.png`, fullPage: true });
  await mobile.goto(`${origin}/students/${casey}`, { waitUntil: "domcontentloaded" });
  await mobile.getByRole("heading", { name: "Skills Practiced" }).waitFor();
  await mobile.screenshot({ path: `${shots}/student-phone.png`, fullPage: true });
  log("phone Sign-Offs and student overview");

  await page.goto(`${origin}/sign-offs`, { waitUntil: "domcontentloaded" });
  await row.waitFor();
  await row.getByRole("button", { name: "Sign", exact: true }).click();
  const signDialog = page.getByRole("dialog", { name: "Sign This Lesson" });
  await signDialog.getByTestId("skill-picker").waitFor();
  await signDialog.getByRole("button", { name: "Sign drive" }).click();
  await page.getByText("Lesson signed.").waitFor();
  log("signed the drive that has the skills");

  await page.goto(`${origin}/students/${casey}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Skills Practiced" }).waitFor();
  if ((await page.getByTestId("skill-picker").count()) !== 0) throw new Error("skill picker still on the student page");
  await page.goto(`${origin}/sign-offs`, { waitUntil: "domcontentloaded" });
  if ((await page.getByTestId("skill-picker").count()) !== 0) throw new Error("skill picker open on Sign-Offs after signing");
  log("signed drive hides the picker");

  const driveId = sql(
    `select d.id from public.drives d join public.drive_skills ds on ds.drive_id = d.id join public.skill_catalog c on c.id = ds.skill_id where d.student_id = '${casey}' and d.status = 'signed' and c.label = 'Parallel parking' order by d.created_at desc limit 1`,
  );
  const skillId = sql(`select id from public.skill_catalog where school_id is null and label = 'Lane changes'`);
  if (!driveId || !skillId) throw new Error(`missing signed drive or skill (${driveId}, ${skillId})`);
  let refused = "";
  try {
    sql(
      `begin; select set_config('request.jwt.claims', json_build_object('sub','${jordan}','role','authenticated','is_anonymous',false)::text, true); set local role authenticated; select public.set_drive_skills('${driveId}', array['${skillId}']::uuid[]); commit;`,
    );
  } catch (error) {
    refused = String(error.stderr || error.stdout || error.message || error);
  }
  if (!/signed and locked|42501/i.test(refused)) throw new Error(`RPC did not refuse: ${refused}`);
  log("set_drive_skills refuses a signed drive");

  await browser.close();
  log("skills local check done");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
