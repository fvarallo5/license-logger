// Local-stack Money check: record $123.45 on a $550.00 invoice (balance $426.55), totals strip,
// Instructor Pay total and CSV, a front desk without pay access gets No Access, and screenshots.
// The desk must already be running against `supabase start` (not demo mode).
// Usage: BASE_URL=http://127.0.0.1:5199 node e2e/money.local.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://127.0.0.1:5199";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const projectId = readFileSync(new URL("../../../supabase/config.toml", import.meta.url), "utf8").match(/^project_id = "(.+)"/m)?.[1];
const db = process.env.DB_CONTAINER || `supabase_db_${projectId}`;
const shots = process.env.SHOTS || "screenshots/f09";
const invoiceId = "61000000-0000-4000-8000-0000000f0900";
const lessonId = "50000000-0000-4000-8000-0000000f0901";

const log = (step) => console.log(`PASS ${step}`);
const sql = (query) => execFileSync("docker", ["exec", db, "psql", "-U", "postgres", "-At", "-c", query], { encoding: "utf8" }).trim();

function seed() {
  sql(`delete from public.payments where invoice_id = '${invoiceId}'`);
  sql(`delete from public.invoice_lines where invoice_id = '${invoiceId}'`);
  sql(`delete from public.invoices where id = '${invoiceId}'`);
  sql(
    `insert into public.invoices (id, school_id, customer_id, student_id, doc_number, txn_date, due_date, subtotal_cents, total_cents, balance_cents, status)
     values ('${invoiceId}', '10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001',
             '20000000-0000-4000-8000-000000000001', 'F09-550', current_date, current_date + 14, 55000, 55000, 55000, 'open')`,
  );
  // Jordan earns $35.00 an hour and taught 1.5 hours on the 1st of this month: $52.50.
  sql(`update public.school_members set hourly_rate_cents = 3500 where user_id = '00000000-0000-4000-8000-000000000002'`);
  sql(`delete from public.lessons where id = '${lessonId}'`);
  sql(
    `insert into public.lessons (id, school_id, student_id, instructor_id, start_at, end_at, topic, pickup, status, created_by)
     values ('${lessonId}', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
             '00000000-0000-4000-8000-000000000002', date_trunc('month', now()) + interval '1 day 15 hours',
             date_trunc('month', now()) + interval '1 day 16 hours 30 minutes', 'F09 taught', 'Green Light lot', 'taught',
             '00000000-0000-4000-8000-000000000003')`,
  );
}

async function signIn(page, email, landing, heading) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.goto(`${origin}${landing}`, { waitUntil: "domcontentloaded" });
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
  seed();
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  ctx.setDefaultTimeout(90000);
  const page = await ctx.newPage();
  await signIn(page, "owner@greenlight.example", "/money/invoices", "Invoices & Payments");
  log("owner opened Invoices & Payments");

  const row = page.getByRole("row", { name: /F09-550/ });
  await row.waitFor();
  const outstandingBefore = sql("select coalesce(sum(balance_cents),0) from public.invoices where status in ('open','partially_paid')");
  const strip = page.getByRole("region", { name: "Money totals" });
  await strip.getByText("$" + (Number(outstandingBefore) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })).waitFor();
  log(`totals strip shows the server sum (${outstandingBefore} cents outstanding)`);
  await page.screenshot({ path: `${shots}/invoices.png`, fullPage: true });

  await row.getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("dialog", { name: "Record Payment" });
  await dialog.getByLabel("Customer").selectOption({ index: 1 });
  await dialog.getByLabel("Amount in dollars").fill("123.45");
  await dialog.getByText("New balance: $426.55").waitFor();
  log("dialog previews New balance: $426.55 before saving");
  await page.screenshot({ path: `${shots}/record-payment.png` });
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await page.getByText("Payment of $123.45 recorded.").waitFor();
  await page
    .getByRole("row", { name: /F09-550/ })
    .getByText("$426.55")
    .waitFor();
  const stored = sql(`select balance_cents || '/' || status from public.invoices where id = '${invoiceId}'`);
  if (stored !== "42655/partially_paid") throw new Error(`stored ${stored}`);
  const paid = sql(`select amount_cents from public.payments where invoice_id = '${invoiceId}'`);
  if (paid !== "12345") throw new Error(`payment stored ${paid}`);
  log("$123.45 on $550.00 leaves $426.55 (42655 cents, partially_paid)");
  await page.getByRole("button", { name: "Paid", exact: true }).click();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("row", { name: /F09-550/ }).waitFor();
  log("filter chips switch to All");

  await page.getByRole("tab", { name: "Packages" }).click();
  await page.getByRole("heading", { level: 1, name: "Packages" }).waitFor();
  await page.getByRole("list", { name: "Packages" }).getByRole("heading").first().waitFor();
  await page.screenshot({ path: `${shots}/packages.png`, fullPage: true });
  log("packages render as cards");

  await page.getByRole("tab", { name: "Instructor Pay" }).click();
  await page.getByRole("heading", { level: 1, name: "Instructor Pay" }).waitFor();
  await page.getByRole("button", { name: "This week", exact: true }).waitFor();
  const table = page.getByRole("table");
  await table.getByRole("row", { name: /Jordan Hale.*\$35\.00.*\$52\.50/ }).waitFor();
  await table.getByRole("row", { name: /^Total.*\$52\.50/ }).waitFor();
  await page.screenshot({ path: `${shots}/instructor-pay.png`, fullPage: true });
  log("instructor pay shows Jordan 1.5 h at $35.00 = $52.50 and the server total row");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const path = await download.path();
  const csv = readFileSync(path, "utf8");
  if (!csv.includes("Jordan Hale,1.50,35.00,52.50") || !csv.includes("Total,,,52.50")) throw new Error(`bad csv: ${csv}`);
  log(`CSV export downloads ${download.suggestedFilename()} with the total row`);
  await page.getByRole("button", { name: "Last week", exact: true }).click();
  await page
    .getByText(/No taught lessons in this period/)
    .waitFor()
    .catch(() => {});
  await ctx.clearCookies();
  await page.evaluate(() => localStorage.clear());

  // Front desk without pay access: no Money rail item, No Access on the direct URL.
  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
  await signIn(page, "desk@greenlight.example", "/money/invoices", /No Access|Access/);
  if ((await page.getByRole("link", { name: "Money" }).count()) !== 0) throw new Error("Money link visible without pay access");
  await page.screenshot({ path: `${shots}/no-access.png` });
  log("front desk without pay sees No Access on /money/invoices");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
