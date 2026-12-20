// Today and Needs Attention smoke: routes for every kind, plus role screenshots.
// Usage (from apps/dashboard): node scripts/f05-smoke.mjs
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dashboard = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4327;
const origin = `http://127.0.0.1:${port}`;
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PREFIX = {
  car_due: "/school/fleet?car=",
  drive_waiting_family: "/sign-offs?drive=",
  drive_waiting_school: "/sign-offs?drive=",
  invoice_overdue: "/money/invoices?invoice=",
  lesson_no_car: "/?panel=lesson&lesson=",
  lesson_unmarked: "/?panel=lesson&lesson=",
  request_new: "/schedule?tab=requests&request=",
  staff_license_expiring: "/school/staff?member=",
  student_milestone: "/students/",
};

const roles = [
  ["owner", ""],
  ["front_desk", "demoRole=front_desk"],
  ["instructor", "demoRole=instructor"],
];

const sizes = [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
];

function waitForPort() {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const tick = () => {
      const socket = createConnection({ port, host: "127.0.0.1" }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        tries += 1;
        if (tries > 80) reject(new Error("demo server did not start"));
        else setTimeout(tick, 250);
      });
    };
    tick();
  });
}

function withRole(pathname, query) {
  const joiner = pathname.includes("?") ? "&" : "?";
  return query ? `${origin}${pathname}${joiner}${query}` : `${origin}${pathname}`;
}

const server = spawn("npx", ["vite", "--mode", "demo", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
  cwd: dashboard,
  stdio: "ignore",
});

try {
  await waitForPort();
  const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
  const shotDir = path.join(dashboard, "screenshots", "f05");
  await mkdir(shotDir, { recursive: true });
  try {
    for (const [role, query] of roles) {
      for (const [size, viewport] of sizes) {
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        await page.goto(withRole("/", query), { waitUntil: "networkidle" });
        await page.getByRole("heading", { level: 1, name: "Today" }).waitFor();
        await page.getByRole("heading", { name: "Needs Attention" }).waitFor();
        if ((await page.locator("[data-testid=calendar-map-split]").count()) !== 0) {
          throw new Error(`${role} ${size} still shows the calendar map`);
        }
        const file = path.join(shotDir, `${role}-${size}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log("saved", path.relative(dashboard, file));
        await page.close();
      }
    }

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(withRole("/", ""), { waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 1, name: "Today" }).waitFor();
    const bell = page.getByRole("button", { name: /Needs attention, \d+/ });
    const bellCount = Number((await bell.getAttribute("aria-label"))?.match(/(\d+)/)?.[1]);
    const need = Number((await page.getByText(/\d+ need you/).textContent())?.match(/(\d+) need you/)?.[1]);
    const school = Number(await page.getByTestId("kpi-school").textContent());
    const badge = Number(
      (await page.getByRole("link", { name: /Sign-Offs, \d+ waiting/ }).getAttribute("aria-label"))?.match(/(\d+)/)?.[1],
    );
    if (bellCount !== need || badge !== school || !(bellCount > badge)) {
      throw new Error(`counts bell=${bellCount} need=${need} badge=${badge} school=${school}`);
    }
    console.log("counts", { bellCount, need, badge, school });

    await bell.click();
    await page.getByRole("dialog", { name: "Needs Attention" }).waitFor();
    await page.keyboard.press("Escape");

    await page.getByTestId("attention-see-all").click();
    await page.waitForURL(/\/attention$/);
    await page.getByRole("heading", { level: 1, name: "Needs Attention" }).waitFor();
    const rows = await page
      .locator("[data-testid=attention-action]")
      .evaluateAll((els) => els.map((el) => ({ kind: el.getAttribute("data-kind") || "", href: el.getAttribute("href") || "" })));
    const seen = new Map();
    for (const row of rows) seen.set(row.kind, row.href);
    const missing = Object.keys(PREFIX).filter((kind) => !seen.has(kind));
    if (missing.length) throw new Error(`missing kinds: ${missing.join(", ")}`);

    for (const [kind, href] of seen) {
      const prefix = PREFIX[kind];
      if (!href.includes(prefix)) throw new Error(`${kind} href ${href} missing ${prefix}`);
      await page.goto(withRole("/attention", ""), { waitUntil: "networkidle" });
      await page.locator(`[data-testid=attention-action][data-kind="${kind}"]`).first().click();
      await page.waitForURL((url) => `${url.pathname}${url.search}`.includes(prefix));
      if (kind === "lesson_unmarked" || kind === "lesson_no_car") {
        await page.getByRole("dialog", { name: "Lesson" }).waitFor();
      }
      console.log("opened", kind, page.url().replace(origin, ""));
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
