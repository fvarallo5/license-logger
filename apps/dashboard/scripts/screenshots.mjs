// Review shots from the DEMO build (fake data, no network). BrowserRouter paths, no hash.
// Walks the page registry for each role at 1440 px and 390 px, and runs axe in both themes.
// Usage: npm run build:demo && npm run screenshots
// CHROME=/path/to/chrome   BASE_URL=http://127.0.0.1:5173 (skip preview)   AXE_ONLY=1
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { SHOT_PAGES, SHOT_ROLES, demoCanOpen } from "./registry-pages.mjs";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const port = 4319;
const origin = process.env.BASE_URL || `http://127.0.0.1:${port}`;
const outDir = "screenshots";
const widths = [1440, 390];

function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(mac)) return mac;
  return "/usr/bin/google-chrome";
}

function withRole(href, role) {
  if (role === "owner") return href;
  const url = new URL(href, origin);
  url.searchParams.set("demoRole", role);
  return `${url.pathname}${url.search}`;
}

async function waitForOrigin() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(origin);
      if (response.status < 500) return;
    } catch {
      // Preview is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`desk did not answer at ${origin}`);
}

let server;
if (!process.env.BASE_URL) {
  if (!existsSync("dist-demo/index.html")) {
    throw new Error("dist-demo is missing. Run npm run build:demo first.");
  }
  server = spawn("npx", ["vite", "preview", "--outDir", "dist-demo", "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
    stdio: "ignore",
  });
  await waitForOrigin();
}

const browser = await chromium.launch({ executablePath: chromePath(), args: ["--no-sandbox"] });
const axeProblems = [];

async function openPage(page, href, role, theme) {
  await page.goto(`${origin}${withRole(href, role)}`, { waitUntil: "domcontentloaded" });
  if (theme) {
    await page.evaluate((mode) => localStorage.setItem("ll-theme", mode), theme);
    await page.reload({ waitUntil: "domcontentloaded" });
  }
  await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
}

async function runAxe(page, id, theme) {
  await page.addScriptTag({ path: axePath });
  const hits = await page.evaluate(async () => {
    const result = await window.axe.run(document, { resultTypes: ["violations"] });
    return result.violations
      .filter((item) => item.impact === "serious" || item.impact === "critical")
      .map((item) => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        nodes: item.nodes.slice(0, 3).map((node) => node.target.join(" ")),
      }));
  });
  for (const hit of hits) {
    axeProblems.push({ page: id, theme, ...hit });
    console.error(`AXE ${theme} ${id} ${hit.impact} ${hit.id}: ${hit.help} [${hit.nodes.join(" | ")}]`);
  }
}

try {
  const axeContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const axePage = await axeContext.newPage();
  for (const theme of ["light", "dark"]) {
    for (const shot of SHOT_PAGES) {
      const role = demoCanOpen(shot, "owner") ? "owner" : "instructor";
      await openPage(axePage, shot.href, role, theme);
      await runAxe(axePage, shot.id, theme);
      console.log("axe", theme, shot.id);
    }
  }
  await axeContext.close();

  const summary = {
    pages: SHOT_PAGES.length,
    themes: ["light", "dark"],
    seriousOrCritical: axeProblems.length,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/axe-summary.json`, `${JSON.stringify({ summary, problems: axeProblems }, null, 2)}\n`);
  console.log(`axe serious/critical: ${axeProblems.length} across ${SHOT_PAGES.length} pages × light, dark`);
  if (axeProblems.length) throw new Error(`${axeProblems.length} serious or critical axe issues`);
  if (process.env.AXE_ONLY === "1") {
    console.log("AXE_ONLY set, skipping screenshots");
  } else {
    for (const role of SHOT_ROLES) {
      const pages = SHOT_PAGES.filter((shot) => demoCanOpen(shot, role));
      for (const width of widths) {
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : 900 },
          deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        for (const shot of pages) {
          await openPage(page, shot.href, role, "light");
          const dir = `${outDir}/${role}`;
          mkdirSync(dir, { recursive: true });
          const file = `${dir}/${shot.id}-${width}.png`;
          await page.screenshot({ path: file, fullPage: true });
          console.log("saved", file);
        }
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  server?.kill();
}
