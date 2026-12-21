// Family page check against the DEMO build (mock backend, no network): a parent with no school role
// lands on /family, signs a practice drive, rejects one with a reason, gets No Access on /students,
// plus desktop and phone screenshots of every family page.
// Usage: npm run build:demo && npx vite preview --outDir dist-demo --port 4332 --strictPort
//        BASE_URL=http://localhost:4332 node e2e/family.demo.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://localhost:4332";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.env.SHOTS || "screenshots/f12";
const log = (step) => console.log(`PASS ${step}`);

async function familyContext(browser, options) {
  const ctx = await browser.newContext(options);
  ctx.setDefaultTimeout(30000);
  // The demo parent: no school role, linked to two teens.
  await ctx.addInitScript(() => {
    globalThis.__LL_DEMO_ROLE__ = "family";
  });
  return ctx;
}

async function main() {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });

  const ctx = await familyContext(browser, { viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "Hours" }).waitFor();
  if (new URL(page.url()).pathname !== "/family") throw new Error(`landed on ${page.url()}`);
  await page.getByRole("progressbar").first().waitFor();
  await page.screenshot({ path: `${shots}/demo-hours-desktop.png`, fullPage: true });
  log("family lands on /family");

  const menu = page.getByRole("navigation", { name: "Family pages" });
  await menu.getByRole("link", { name: "Sign Drives" }).click();
  const list = page.getByRole("list", { name: "Practice drives waiting for you" });
  await list.waitFor();
  await page.screenshot({ path: `${shots}/demo-sign-desktop.png`, fullPage: true });
  const before = await list.getByRole("listitem").count();
  await list
    .getByRole("button", { name: /^Sign practice drive/ })
    .first()
    .click();
  await page.getByRole("alertdialog", { name: "Sign This Practice Drive?" }).waitFor();
  await page.screenshot({ path: `${shots}/demo-sign-confirm-desktop.png` });
  await page.getByRole("button", { name: "Sign drive" }).click();
  await page.getByText("Practice drive signed.").waitFor();
  if ((await list.getByRole("listitem").count()) !== before - 1) throw new Error("signed drive still listed");
  log("sign a practice drive");

  await list
    .getByRole("button", { name: /^Reject practice drive/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Reject This Practice Drive" });
  const submit = dialog.getByRole("button", { name: "Reject drive" });
  if (!(await submit.isDisabled())) throw new Error("reject enabled without a reason");
  await dialog.getByLabel("What's wrong with it?").fill("Wrong day, we drove Sunday");
  await page.screenshot({ path: `${shots}/demo-reject-desktop.png` });
  await submit.click();
  await page.getByText(/sent back to/).waitFor();
  log("reject with a reason");

  for (const [name, file] of [
    ["Lessons", "demo-lessons-desktop.png"],
    ["Billing", "demo-billing-desktop.png"],
    ["Documents", "demo-documents-desktop.png"],
  ]) {
    await menu.getByRole("link", { name }).click();
    await page.getByRole("heading", { level: 1, name }).waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${file}`, fullPage: true });
  }
  log("Lessons, Billing, Documents");

  await page.goto(`${origin}/students`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1, name: "No Access" }).waitFor();
  await page.screenshot({ path: `${shots}/demo-students-noaccess.png`, fullPage: true });
  log("No Access on /students");
  await ctx.close();

  const phoneCtx = await familyContext(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await phoneCtx.newPage();
  await phone.goto(`${origin}/family`, { waitUntil: "domcontentloaded" });
  await phone.getByRole("heading", { level: 1, name: "Hours" }).waitFor();
  await phone.getByRole("progressbar").first().waitFor();
  const dock = phone.getByRole("navigation", { name: "Family pages, phone" });
  await phone.screenshot({ path: `${shots}/demo-hours-phone.png`, fullPage: true });
  await dock.getByRole("link", { name: "Sign Drives" }).click();
  await phone.getByRole("list", { name: "Practice drives waiting for you" }).waitFor();
  await phone.screenshot({ path: `${shots}/demo-sign-phone.png`, fullPage: true });
  await dock.getByRole("link", { name: "Lessons" }).click();
  await phone.getByRole("heading", { level: 1, name: "Lessons" }).waitFor();
  await phone.screenshot({ path: `${shots}/demo-lessons-phone.png`, fullPage: true });
  await dock.getByRole("button", { name: "More" }).click();
  await phone.getByRole("dialog", { name: "More" }).waitFor();
  await phone.screenshot({ path: `${shots}/demo-more-phone.png` });
  await phone.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Billing" }).click();
  await phone.getByRole("heading", { level: 1, name: "Billing" }).waitFor();
  await phone.waitForTimeout(300);
  await phone.screenshot({ path: `${shots}/demo-billing-phone.png`, fullPage: true });
  log("phone dock and More sheet");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
