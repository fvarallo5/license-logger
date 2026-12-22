// Shared sign-in for menu-group specs against the local stack.
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

export const origin = process.env.BASE_URL || "http://127.0.0.1:5173";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(mac)) return mac;
  return "/usr/bin/google-chrome";
}

export async function check(email, landing, heading, fn) {
  const browser = await chromium.launch({ executablePath: chromePath(), args: ["--no-sandbox"], headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.setDefaultTimeout(60000);
  try {
    let last = "sign-in did not finish";
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await page.goto(`${origin}${landing}`, { waitUntil: "domcontentloaded" });
      await page.locator("#email").waitFor();
      await page.locator("#email").fill(email);
      await page.locator("#pw").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      const arrived = await page
        .getByRole("heading", { level: 1, name: heading })
        .waitFor({ timeout: 25000 })
        .then(() => true)
        .catch(() => false);
      if (arrived) {
        const alert = page.getByRole("alert");
        if ((await alert.count()) > 0) {
          const text = (await alert.first().innerText()).replace(/\s+/g, " ").trim();
          if (text) throw new Error(`sign-in showed an error: ${text}`);
        }
        await fn(page);
        return;
      }
      const alert = page.getByRole("alert");
      last = (await alert.count()) > 0 ? (await alert.first().innerText()).replace(/\s+/g, " ").trim() : last;
      if (!/timed out|retry/i.test(last)) break;
    }
    throw new Error(`sign-in failed for ${email}: ${last}`);
  } finally {
    await browser.close();
  }
}
