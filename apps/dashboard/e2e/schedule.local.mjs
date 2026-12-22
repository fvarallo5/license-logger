// Local-stack Schedule check: book, block, mark taught, reassign, accept, decline.
// The desk must already be running against `supabase start` (not demo mode).
// Usage: BASE_URL=http://127.0.0.1:5196 node e2e/schedule.local.mjs
import { chromium } from "playwright-core";

const origin = process.env.BASE_URL || "http://127.0.0.1:5196";
const email = process.env.LL_EMAIL || "owner@greenlight.example";
const password = process.env.LL_PASSWORD || "LocalOnly-Password1";
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function log(step) {
  console.log(`PASS ${step}`);
}

async function alertText(page) {
  const alert = page.getByRole("alert");
  if ((await alert.count()) === 0) return "";
  return (await alert.first().innerText()).replace(/\s+/g, " ").trim();
}

async function failIfAlert(page, step) {
  const text = await alertText(page);
  if (text) throw new Error(`${step} showed an error: ${text}`);
}

async function signIn(page) {
  let last = "sign-in did not finish";
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.goto(`${origin}/schedule`, { waitUntil: "domcontentloaded" });
    await page.locator("#email").waitFor();
    await page.locator("#email").fill(email);
    await page.locator("#pw").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    const schedule = page.getByRole("heading", { level: 1, name: "Schedule" });
    const arrived = await schedule
      .waitFor({ timeout: 25000 })
      .then(() => true)
      .catch(() => false);
    if (arrived) {
      await failIfAlert(page, "sign-in");
      log("signed in as the Green Light owner");
      return;
    }
    last = (await alertText(page)) || last;
    if (!/timed out|retry/i.test(last)) break;
  }
  throw new Error(`sign-in failed: ${last}`);
}

async function reassignAndMark(page) {
  const events = page.locator(".sched-event");
  await events.first().waitFor({ timeout: 20000 });
  const count = await events.count();
  let panel = null;
  let student = "";
  for (let index = 0; index < count; index += 1) {
    await events.nth(index).click({ force: true });
    const open = page.locator(".kit-panel");
    try {
      await open.getByRole("button", { name: "Mark taught" }).waitFor({ timeout: 12000 });
      await open.getByRole("button", { name: "Reassign" }).waitFor({ timeout: 2000 });
      student = (await open.locator("h2").innerText()).trim();
      panel = open;
      break;
    } catch {
      const close = open.getByRole("button", { name: "Close" });
      if ((await close.count()) > 0) await close.click().catch(() => {});
    }
  }
  if (!panel) throw new Error("no booked lesson with Mark taught and Reassign");

  const instructorLine = await panel.locator("p", { hasText: "Instructor:" }).innerText();
  const nextInstructor = instructorLine.includes("Alex Rivera") ? "Jordan Hale" : "Alex Rivera";
  await panel.getByRole("button", { name: "Reassign" }).click();
  const dialog = page.getByRole("dialog", { name: "Reassign Lesson" });
  await dialog.getByLabel("New instructor").selectOption({ label: nextInstructor });
  await dialog.getByRole("button", { name: "Save" }).click();
  await panel.getByText(`Instructor: ${nextInstructor}`).waitFor({ timeout: 20000 });
  await failIfAlert(page, "reassign");
  log(`reassign_lesson moved ${student} to ${nextInstructor}`);

  await panel.getByRole("button", { name: "Mark taught" }).click();
  const skills = page.getByRole("dialog", { name: "Skills Practiced" });
  await skills.getByRole("button", { name: "Skip" }).click();
  await panel.getByText("Taught", { exact: true }).waitFor({ timeout: 20000 });
  await failIfAlert(page, "mark taught");
  if (await panel.getByRole("button", { name: "Mark taught" }).count()) {
    throw new Error("Mark taught stayed available after the lesson was taught");
  }
  log(`mark_lesson set ${student} to taught`);
  await panel.getByRole("button", { name: "Close" }).click();
}

async function bookAndBlock(page) {
  const next = page.getByRole("button", { name: "Next" });
  for (let step = 0; step < 6; step += 1) {
    if ((await page.locator(".sched-event").count()) === 0) break;
    const response = page.waitForResponse((item) => item.url().includes("school_schedule") && item.status() === 200);
    await next.click();
    await response;
  }
  if ((await page.locator(".sched-event").count()) !== 0) {
    throw new Error("could not find an empty day for book and block");
  }

  await page.getByRole("button", { name: "Open 7:00 AM for Jordan Hale" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Book lesson" }).click();
  const book = page.getByRole("dialog", { name: "Book Lesson" });
  await book.getByLabel("Student").selectOption({ label: "Leo Lopez" });
  await book.getByLabel("Instructor").selectOption({ label: "Jordan Hale" });
  await book.getByLabel("Car").selectOption({ label: "None" });
  await book.getByRole("button", { name: "Book" }).click();
  await page.getByRole("button", { name: /Leo Lopez, 7:00 AM/ }).waitFor({ timeout: 20000 });
  await failIfAlert(page, "book");
  log("book_lesson added Leo Lopez at 7:00 AM");

  await page.getByRole("button", { name: "Open 9:00 AM for Jordan Hale" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Block time" }).click();
  const block = page.getByRole("dialog", { name: "Block Time" });
  await block.getByLabel("Reason").fill("Lunch");
  await block.getByRole("button", { name: "Block" }).click();
  await page.getByRole("button", { name: /Blocked time, 9:00 AM/ }).waitFor({ timeout: 20000 });
  await page.getByText("Lunch", { exact: true }).waitFor();
  await failIfAlert(page, "block");
  log("add_block added hatched blocked time labelled Lunch");
}

async function acceptAndDecline(page) {
  await page.getByRole("tab", { name: /Requests/ }).click();
  const casey = page.getByRole("row", { name: /Casey Nguyen/ });
  await casey.waitFor({ timeout: 20000 });
  await casey.getByRole("button", { name: "Accept" }).click();
  await casey.waitFor({ state: "detached", timeout: 20000 });
  await failIfAlert(page, "accept");
  log("accept_reservation accepted Casey Nguyen");

  const drew = page.getByRole("row", { name: /Drew Patel/ });
  await drew.getByRole("button", { name: "Decline" }).click();
  const decline = page.getByRole("dialog", { name: "Decline Request" });
  await decline.getByLabel("Reason").fill("Schedule is full");
  await decline.getByRole("button", { name: "Decline request" }).click();
  await drew.waitFor({ state: "detached", timeout: 20000 });
  await page.getByText("No open requests").waitFor();
  await failIfAlert(page, "decline");
  log("decline_reservation declined Drew Patel");
}

async function availabilityHasNoEditOrPause(page) {
  await page.getByRole("tab", { name: "Availability" }).click();
  await page.getByRole("heading", { name: "Availability" }).waitFor();
  await page.getByRole("button", { name: "Add template" }).waitFor();
  for (const name of ["Edit", "Pause", "Resume"]) {
    if ((await page.getByRole("button", { name, exact: true }).count()) !== 0) {
      throw new Error(`${name} is still on Availability`);
    }
  }
  log("edit and pause are absent");
}

const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
try {
  await signIn(page);
  await reassignAndMark(page);
  await bookAndBlock(page);
  await acceptAndDecline(page);
  await availabilityHasNoEditOrPause(page);
  console.log("PASS schedule local stack");
} catch (error) {
  const text = await page
    .locator("body")
    .innerText()
    .catch(() => "");
  console.error(String(error?.stack || error));
  console.error("--- page ---");
  console.error(text.slice(0, 4000));
  process.exitCode = 1;
} finally {
  await browser.close();
}
