// Schedule screenshots: day, week, month, map, panel, requests, availability.
// Usage (from apps/dashboard): node scripts/f06-smoke.mjs
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dashboard = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4328;
const origin = `http://127.0.0.1:${port}`;
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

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

const server = spawn("npx", ["vite", "--mode", "demo", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
  cwd: dashboard,
  stdio: "ignore",
});

try {
  await waitForPort();
  const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
  const shotDir = path.join(dashboard, "screenshots", "f06");
  await mkdir(shotDir, { recursive: true });
  try {
    for (const [size, viewport] of sizes) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      await page.goto(`${origin}/schedule`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Schedule" }).waitFor();
      await page
        .getByRole("button", { name: /Jordan Castillo/ })
        .first()
        .waitFor();
      const map = page.getByRole("button", { name: "Map" });
      if (size === "phone" && (await map.getAttribute("aria-pressed")) === "true") await map.click();
      if (size === "desktop" && (await map.getAttribute("aria-pressed")) !== "true") await map.click();
      await page.screenshot({ path: path.join(shotDir, `day-${size}.png`), fullPage: true });

      await page.getByRole("tab", { name: "Week" }).click();
      await page.getByTestId("schedule-week").waitFor();
      await page.screenshot({ path: path.join(shotDir, `week-${size}.png`), fullPage: true });

      await page.getByRole("tab", { name: "Month" }).click();
      await page.getByTestId("schedule-month").waitFor();
      await page.screenshot({ path: path.join(shotDir, `month-${size}.png`), fullPage: true });

      await page.getByRole("tab", { name: "Day" }).click();
      await page.getByTestId("schedule-day").waitFor();
      if ((await map.getAttribute("aria-pressed")) !== "true") await map.click();
      await page.locator(".ll-lesson-map-canvas").waitFor({ state: "attached" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(shotDir, `map-${size}.png`), fullPage: true });

      await page
        .getByRole("button", { name: /Jordan Castillo/ })
        .first()
        .click();
      await page.getByRole("dialog", { name: "Jordan Castillo" }).waitFor();
      await page.screenshot({ path: path.join(shotDir, `panel-${size}.png`), fullPage: true });

      await page.goto(`${origin}/schedule?tab=requests`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Requests" }).waitFor();
      await page.getByRole("button", { name: "Accept" }).first().waitFor();
      await page.screenshot({ path: path.join(shotDir, `requests-${size}.png`), fullPage: true });

      await page.goto(`${origin}/schedule?tab=availability`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Availability" }).waitFor();
      await page.getByRole("heading", { name: "Marcus weekdays" }).waitFor();
      await page.screenshot({ path: path.join(shotDir, `availability-${size}.png`), fullPage: true });
      console.log("saved", size);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
