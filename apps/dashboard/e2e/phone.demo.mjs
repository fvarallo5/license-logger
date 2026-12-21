// F14 phone check against the DEMO build, served with the real public/_headers CSP enforced:
// the dock and More sheet at 390 px, no dock at 768 px, the desktop-only note, the offline banner,
// zero CSP violations on every page, and a screenshot of every page at 390 px and 768 px.
// Usage (from apps/dashboard): npm run build:demo && node e2e/phone.demo.mjs
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const dist = join(process.cwd(), "dist-demo");
const port = Number(process.env.PORT || 4339);
const origin = `http://127.0.0.1:${port}`;
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.env.SHOTS || "screenshots/f14";
const log = (step) => console.log(`PASS ${step}`);
const fail = (message) => {
  throw new Error(message);
};

const headerText = readFileSync(join(dist, "_headers"), "utf8");
const csp = headerText
  .split("\n")
  .find((line) => line.trim().startsWith("Content-Security-Policy:"))
  ?.trim()
  .slice("Content-Security-Policy:".length)
  .trim();
if (!csp) fail("public/_headers has no enforced Content-Security-Policy");

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
  let file = normalize(join(dist, pathname));
  if (!file.startsWith(dist) || !existsSync(file) || pathname.endsWith("/")) file = join(dist, "index.html");
  res.writeHead(200, {
    "Content-Type": types[extname(file)] || "application/octet-stream",
    "Content-Security-Policy": csp,
    "X-Content-Type-Options": "nosniff",
  });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));

const OWNER = [
  ["today", "/"],
  ["attention", "/attention"],
  ["schedule", "/schedule"],
  ["schedule-requests", "/schedule?tab=requests"],
  ["schedule-availability", "/schedule?tab=availability"],
  ["students", "/students"],
  ["students-requests", "/students?tab=requests"],
  ["students-former", "/students?tab=former"],
  ["student-detail", "/students/s-1"],
  ["sign-offs", "/sign-offs"],
  ["money-invoices", "/money/invoices"],
  ["money-packages", "/money/packages"],
  ["money-instructor-pay", "/money/instructor-pay"],
  ["staff", "/school/staff"],
  ["cars", "/school/fleet"],
  ["cars-lots", "/school/fleet?tab=lots"],
  ["settings", "/school/settings"],
  ["settings-integrations", "/school/settings/integrations"],
  ["help", "/help"],
];
const INSTRUCTOR = [
  ["instructor-today", "/"],
  ["instructor-schedule", "/schedule"],
  ["instructor-my-pay", "/my-pay"],
];
const FAMILY = [
  ["family-hours", "/family"],
  ["family-sign", "/family/sign"],
  ["family-lessons", "/family/lessons"],
  ["family-billing", "/family/billing"],
  ["family-documents", "/family/documents"],
];
const SIZES = [
  ["390", { width: 390, height: 844 }],
  ["768", { width: 768, height: 1024 }],
];

const violations = [];
async function newContext(browser, viewport, role) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: "block" });
  ctx.setDefaultTimeout(30000);
  await ctx.addInitScript((demoRole) => {
    if (demoRole) globalThis.__LL_DEMO_ROLE__ = demoRole;
    document.addEventListener("securitypolicyviolation", (e) => {
      (globalThis.__csp ||= []).push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  }, role);
  return ctx;
}

async function visit(page, where, name, size) {
  const messages = [];
  const onConsole = (msg) => /content security policy|refused to/i.test(msg.text()) && messages.push(msg.text());
  page.on("console", onConsole);
  await page.goto(`${origin}${where}`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForTimeout(400);
  const seen = await page.evaluate(() => globalThis.__csp || []);
  page.off("console", onConsole);
  for (const item of [...seen, ...messages]) violations.push(`${name}@${size}: ${item}`);
  await page.screenshot({ path: `${shots}/${name}-${size}.png`, fullPage: true });
}

mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true });
try {
  for (const [group, role, list] of [
    ["owner", "owner", OWNER],
    ["instructor", "instructor", INSTRUCTOR],
    ["family", "family", FAMILY],
  ]) {
    for (const [size, viewport] of SIZES) {
      const ctx = await newContext(browser, viewport, role);
      const page = await ctx.newPage();
      for (const [name, where] of list) await visit(page, where, name, size);
      log(`${group}: ${list.length} pages at ${size} px`);
      await ctx.close();
    }
  }
  if (violations.length) fail(`CSP violations:\n${violations.join("\n")}`);
  log("no CSP violations on any page");

  // Dock at 390 px, none at 768 px.
  let ctx = await newContext(browser, SIZES[0][1], "owner");
  let page = await ctx.newPage();
  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  const dock = page.getByRole("navigation", { name: "Main, phone" });
  await dock.waitFor();
  for (const label of ["Today", "Schedule", "Students"]) await dock.getByRole("link", { name: label }).waitFor();
  const box = await dock.getByRole("link", { name: "Today" }).boundingBox();
  if (!box || box.height < 44) fail("dock target under 44 px");
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  if (pageWidth > 390) fail(`page scrolls sideways at 390 px (${pageWidth})`);
  await dock.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("dialog", { name: "More" });
  await sheet.waitFor();
  await sheet.getByRole("link", { name: "Money" }).waitFor();
  await sheet.getByRole("button", { name: "Sign out" }).waitFor();
  await page.screenshot({ path: `${shots}/more-sheet-390.png` });
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  log("dock (4 items, 44 px) and More sheet at 390 px");

  await page.goto(`${origin}/money/instructor-pay`, { waitUntil: "networkidle" });
  await page.getByText("Open on a computer for the full experience").waitFor({ state: "visible" });
  log("desktop-only note shows at 390 px");

  await ctx.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await page.getByRole("status").filter({ hasText: "You're offline" }).waitFor();
  await page.screenshot({ path: `${shots}/offline-390.png` });
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.getByRole("status").filter({ hasText: "You're offline" }).waitFor({ state: "detached" });
  log("offline banner appears and clears");
  await ctx.close();

  ctx = await newContext(browser, SIZES[1][1], "owner");
  page = await ctx.newPage();
  await page.goto(`${origin}/money/instructor-pay`, { waitUntil: "networkidle" });
  if (await page.getByRole("navigation", { name: "Main, phone" }).isVisible()) fail("dock shows at 768 px");
  if (await page.getByText("Open on a computer for the full experience").isVisible()) fail("desktop note shows at 768 px");
  await page.getByRole("navigation", { name: "Main" }).waitFor();
  log("768 px shows the rail, not the dock or the desktop note");
  await ctx.close();

  ctx = await newContext(browser, SIZES[0][1], "instructor");
  page = await ctx.newPage();
  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  const idock = page.getByRole("navigation", { name: "Main, phone" });
  await idock.waitFor();
  const names = await idock.getByRole("link").allInnerTexts();
  if (names.join("|") !== "Today|My Schedule|Sign-Offs|My Students") fail(`instructor dock: ${names.join("|")}`);
  log("instructor dock order");
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
