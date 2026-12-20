// Settings check against the DEMO build (mock backend, no network):
// save the school profile and booking rules, flip a notification, plus a screenshot of every section.
// Usage: npm run build:demo && npx vite preview --outDir dist-demo --port 4331 --strictPort
//        BASE_URL=http://localhost:4331 node e2e/settings.demo.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://localhost:4331";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.env.SHOTS || "screenshots/f11";
const log = (step) => console.log(`PASS ${step}`);

async function main() {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(30000);
  const page = await ctx.newPage();
  const menu = () => page.getByRole("navigation", { name: "Settings sections" });
  const saved = () => page.getByRole("status").filter({ hasText: "Saved." });

  await page.goto(`${origin}/school/settings`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
  await page.getByLabel("School name").waitFor();
  await page.waitForFunction(() => document.querySelector("#school-name")?.value === "Lone Star Driving Academy");

  // School Profile: edit and save, time zone shows friendly names.
  await page.getByLabel("School name").fill("Lone Star Driving Co");
  await page.getByLabel("Phone").fill("(512) 555-0199");
  await page.getByLabel("Time zone").selectOption({ label: "Mountain time (Denver)" });
  await page.screenshot({ path: `${shots}/1-school-profile.png`, fullPage: true });
  await page.getByRole("button", { name: "Save changes" }).click();
  await saved().waitFor();
  log("saved school profile");

  // Booking Rules.
  await menu().getByRole("link", { name: "Booking Rules" }).click();
  await page.getByLabel("Default lesson (minutes)").fill("90");
  await page.getByLabel("Cancel window (hours)").fill("12");
  await page.getByLabel("Who starts a lesson drive").selectOption({ label: "Either one" });
  await page.screenshot({ path: `${shots}/2-booking-rules.png`, fullPage: true });
  await page.getByRole("button", { name: "Save changes" }).click();
  await saved().waitFor();
  log("saved booking rules");

  // Lesson Types.
  await menu().getByRole("link", { name: "Lesson Types" }).click();
  await page.getByText("Behind the wheel").waitFor();
  await page.screenshot({ path: `${shots}/3-lesson-types.png`, fullPage: true });
  log("lesson types list");

  // Integrations: QuickBooks is off in the demo build.
  await menu().getByRole("link", { name: "Integrations" }).click();
  await page.getByText("QuickBooks isn’t available yet").waitFor();
  await page.screenshot({ path: `${shots}/4-integrations.png`, fullPage: true });
  log("integrations says QuickBooks isn’t available yet");

  // Notifications.
  await menu().getByRole("link", { name: "Notifications" }).click();
  const digest = page.getByLabel(/Daily digest/);
  await digest.waitFor();
  await digest.check();
  await page.screenshot({ path: `${shots}/5-notifications.png`, fullPage: true });
  log("flipped the daily digest");

  // Danger Zone.
  await menu().getByRole("link", { name: "Danger Zone" }).click();
  await page.getByText("Nothing Risky Here Yet").waitFor();
  await page.screenshot({ path: `${shots}/6-danger-zone.png`, fullPage: true });
  log("danger zone");

  // Old address still lands on Integrations.
  await page.goto(`${origin}/quickbooks`, { waitUntil: "domcontentloaded" });
  await page.getByText("QuickBooks isn’t available yet").waitFor();
  log("/quickbooks redirects to Integrations");

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
