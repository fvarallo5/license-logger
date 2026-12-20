// Staff and Cars & Lots check against the DEMO build (mock backend, no network):
// invite, revoke, add a car, edit compliance dates, pin a lot by address search, plus screenshots.
// Usage: npm run build:demo && npx vite preview --outDir dist-demo --port 4331 --strictPort
//        BASE_URL=http://localhost:4331 node e2e/staff-fleet.demo.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://localhost:4331";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.env.SHOTS || "screenshots/f10";
const log = (step) => console.log(`PASS ${step}`);

async function main() {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(30000);
  const page = await ctx.newPage();

  // Staff: invite with a role label, then revoke.
  await page.goto(`${origin}/school/staff`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Staff" }).waitFor();
  await page.getByText("new.instructor@example.com").waitFor();
  await page.screenshot({ path: `${shots}/staff-desktop.png`, fullPage: true });
  await page.getByRole("button", { name: "Invite staff" }).click();
  const invite = page.getByRole("dialog", { name: "Invite Staff" });
  await invite.getByLabel("Email").fill("sam.front@example.com");
  await invite.getByLabel("Role").selectOption({ label: "Front desk" });
  await invite.getByRole("button", { name: "Send invite" }).click();
  await page.getByText("sam.front@example.com").waitFor();
  log("invited sam.front@example.com as Front desk");
  await page.getByRole("button", { name: "Revoke sam.front@example.com" }).click();
  await page.getByText("sam.front@example.com").waitFor({ state: "detached" });
  log("revoked the invite");

  // Cars: add a car, set a past registration date and a service date inside 30 days.
  await page.goto(`${origin}/school/fleet`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Cars & Lots" }).waitFor();
  await page.getByRole("button", { name: "Add car" }).click();
  const add = page.getByRole("dialog", { name: "Add Car" });
  await add.getByLabel("Name").fill("Silver Fit");
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("cell", { name: "Silver Fit", exact: true }).waitFor();
  log("added car Silver Fit");
  await page.getByRole("button", { name: "Actions for Silver Fit" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Silver Fit" });
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (offset) => {
    const d = new Date(Date.now() + offset * 864e5);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  await edit.getByLabel("Service due").fill(iso(10));
  await edit.getByLabel("Reg due").fill(iso(-5));
  await edit.getByLabel("Ins due").fill(iso(200));
  await edit.getByRole("button", { name: "Save" }).click();
  const row = page.getByRole("row", { name: /Silver Fit/ });
  await row.getByText(/in 10 days/).waitFor();
  await row.getByText(/5 days overdue/).waitFor();
  log("edited compliance dates: amber at 10 days, red when past");
  await page.screenshot({ path: `${shots}/cars-desktop.png`, fullPage: true });

  // Lots: search an address through the geocode function and pin the lot.
  await page.getByRole("tab", { name: "Lots" }).click();
  await page.getByLabel("Search address").waitFor();
  await page.getByLabel("Search address").fill("1 Main St");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("listbox", { name: "Address matches" }).getByRole("button").first().click();
  await page.getByText(/Saved pin for/).waitFor();
  log("pinned a lot from an address search");
  await page.screenshot({ path: `${shots}/lots-desktop.png`, fullPage: true });

  // Phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/school/staff`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Staff" }).waitFor();
  await page.getByText("new.instructor@example.com").waitFor();
  await page.screenshot({ path: `${shots}/staff-phone.png`, fullPage: true });
  await page.goto(`${origin}/school/fleet`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Cars & Lots" }).waitFor();
  await page.getByText("Blue Civic", { exact: true }).waitFor();
  await page.screenshot({ path: `${shots}/cars-phone.png`, fullPage: true });
  await page.goto(`${origin}/school/fleet?tab=lots`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Search address").waitFor();
  await page.screenshot({ path: `${shots}/lots-phone.png`, fullPage: true });
  log("screenshots saved");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
