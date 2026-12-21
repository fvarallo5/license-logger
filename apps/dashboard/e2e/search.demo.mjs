// Search palette check against the DEMO build (mock backend, no network): keyboard only.
// Usage: npm run build:demo && npx vite preview --outDir dist-demo --port 4331 --strictPort
//        BASE_URL=http://localhost:4331 node e2e/search.demo.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://localhost:4331";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.env.SHOTS || "screenshots/f13";
const log = (step) => console.log(`PASS ${step}`);

async function main() {
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(30000);
  const page = await ctx.newPage();

  await page.goto(`${origin}/students`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Search" }).waitFor();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await dialog.waitFor();
  log("Ctrl K opens the palette");

  await page.keyboard.type("blue");
  await dialog.getByRole("option", { name: /Blue Civic/ }).waitFor();
  await page.screenshot({ path: `${shots}/search-open.png` });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  log("Escape closes it");

  await page.keyboard.press("Control+k");
  await page.keyboard.type("pack");
  await dialog.getByRole("option", { name: /Packages/ }).waitFor();
  await page.keyboard.press("Enter");
  await page.waitForURL("**/money/packages");
  log("Enter on a page navigates");

  await page.keyboard.press("Control+k");
  await page.keyboard.type("al");
  const students = dialog.getByRole("group", { name: "Students" });
  await students.waitFor();
  await students.getByRole("option").first().click();
  await page.getByTestId("student-panel").waitFor();
  await page.screenshot({ path: `${shots}/search-student-panel.png` });
  log("A student result opens the side panel");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
