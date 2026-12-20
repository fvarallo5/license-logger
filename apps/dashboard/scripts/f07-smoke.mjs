// Students smoke: the list (with filters kept in the URL) and every student tab, desktop and phone.
// Usage (from apps/dashboard): node scripts/f07-smoke.mjs
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dashboard = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4329;
const origin = `http://127.0.0.1:${port}`;
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const sizes = [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
];
const tabs = ["Overview", "Drives", "Lessons", "Billing", "Family", "Documents"];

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

function check(ok, message) {
  if (!ok) throw new Error(message);
  console.log(`PASS ${message}`);
}

const server = spawn("npx", ["vite", "--mode", "demo", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
  cwd: dashboard,
  stdio: "ignore",
});

try {
  await waitForPort();
  const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
  const shotDir = path.join(dashboard, "screenshots", "f07");
  await mkdir(shotDir, { recursive: true });
  try {
    for (const [size, viewport] of sizes) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      await page.goto(`${origin}/students`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Students" }).waitFor();
      await page.getByText("Avery Brooks").first().waitFor();
      await page.screenshot({ path: path.join(shotDir, `list-${size}.png`), fullPage: true });

      await page.getByLabel("Search students").fill("avery");
      await page.getByRole("button", { name: "Has drives waiting" }).click();
      await page.waitForFunction(() => location.search.includes("q=avery") && location.search.includes("waiting=1"));
      await page.reload({ waitUntil: "networkidle" });
      check((await page.getByLabel("Search students").inputValue()) === "avery", `${size}: search survives a reload`);
      await page.screenshot({ path: path.join(shotDir, `list-filtered-${size}.png`), fullPage: true });

      await page.goto(`${origin}/students`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Link app student" }).waitFor();
      await page.screenshot({ path: path.join(shotDir, `list-split-${size}.png`), fullPage: true });

      for (const tab of tabs) {
        const query = tab === "Overview" ? "" : `?tab=${tab.toLowerCase()}`;
        await page.goto(`${origin}/students/s-1${query}`, { waitUntil: "networkidle" });
        await page.getByRole("heading", { level: 1, name: "Jordan Castillo" }).waitFor();
        await page.getByRole("tab", { name: tab, selected: true }).waitFor();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(shotDir, `${tab.toLowerCase()}-${size}.png`), fullPage: true });
      }
      console.log("saved", size);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
