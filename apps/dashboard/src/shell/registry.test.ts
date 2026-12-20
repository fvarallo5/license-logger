import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { t } from "../l10n/t";
import type { Membership, Role } from "../lib/types";
import { RAIL_ICONS } from "./icons";
import { PAGES, REDIRECTS, canOpen, dockSlot, matchPage, nestTabs, pageTitle, railEntries, routePaths, type Page } from "./pages";

function page(id: string): Page {
  const found = PAGES.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

const school = {
  id: "s1",
  name: "North Loop Driving",
  city: "Austin",
  phone: "",
  timezone: "America/Chicago",
  default_lesson_minutes: 60,
  cancel_window_hours: 24,
  who_starts: "instructor",
  package_draw: "on_complete",
  notify_settings: { signoff_reminders: true, daily_digest: false },
};

function member(role: Role, access: Record<string, boolean> = {}): Membership {
  return { school_id: school.id, user_id: "u", role, access, schools: school };
}

function railIds(role: Role, access: Record<string, boolean> = {}) {
  return railEntries(member(role, access)).map((entry) => entry.id);
}

describe("page registry", () => {
  it("keeps every rail label to one short word", () => {
    for (const page of PAGES) {
      const label = t(page.railLabelKey);
      expect(label.length, `${page.id} “${label}”`).toBeLessThanOrEqual(10);
      expect(label.trim(), page.id).not.toBe("");
    }
  });

  it("uses a real icon for every page", () => {
    for (const page of PAGES) expect(RAIL_ICONS[page.icon], page.id).toBeTruthy();
  });

  it("matches the owner, admin, and front desk rails in UX plan §2", () => {
    const desk = ["today", "schedule", "students", "sign-offs", "money", "staff", "cars", "settings", "help"];
    expect(railIds("owner")).toEqual(desk);
    expect(railIds("admin")).toEqual(desk);
    expect(railIds("front_desk", { pay: true })).toEqual(desk.filter((id) => id !== "settings"));
    expect(railIds("front_desk")).toEqual(desk.filter((id) => id !== "settings" && id !== "money"));
  });

  it("matches the instructor rail and renames page titles, not the rail", () => {
    expect(railIds("instructor")).toEqual(["today", "schedule", "students", "sign-offs", "my-pay", "help"]);
    const schedule = page("schedule-calendar");
    const students = page("students-enrolled");
    expect(t(schedule.railLabelKey)).toBe("Schedule");
    expect(pageTitle(schedule, "instructor")).toBe("My Schedule");
    expect(pageTitle(students, "instructor")).toBe("My Students");
    expect(pageTitle(page("my-pay"), "instructor")).toBe("My Pay");
  });

  it("builds nest tabs from pages that share a rail", () => {
    const owner = member("owner");
    expect(nestTabs(owner, "schedule").map((tab) => t(tab.labelKey))).toEqual(["Calendar", "Requests", "Availability"]);
    expect(nestTabs(owner, "students").map((tab) => t(tab.labelKey))).toEqual(["Enrolled", "Join Requests", "Former"]);
    expect(nestTabs(owner, "money").map((tab) => t(tab.labelKey))).toEqual(["Invoices", "Packages", "Instructor Pay"]);
    expect(nestTabs(owner, "cars").map((tab) => t(tab.labelKey))).toEqual(["Cars", "Lots"]);
    expect(nestTabs(owner, "settings")).toEqual([]);
    expect(nestTabs(owner, "today")).toEqual([]);
    const instructor = member("instructor");
    expect(nestTabs(instructor, "schedule").map((tab) => t(tab.labelKey))).toEqual(["Calendar", "Availability"]);
    expect(nestTabs(instructor, "students")).toEqual([]);
  });

  it("refuses a page the role cannot open and does not send them home", () => {
    expect(canOpen(page("settings"), member("instructor"))).toBe(false);
    expect(canOpen(page("money-invoices"), member("front_desk"))).toBe(false);
    expect(canOpen(page("money-invoices"), member("front_desk", { pay: true }))).toBe(true);
    expect(canOpen(page("my-pay"), member("owner"))).toBe(false);
    expect(canOpen(page("schedule-requests"), member("instructor"))).toBe(false);
  });

  it("redirects every old path from UX plan §2", () => {
    expect(REDIRECTS).toEqual([
      { from: "/board", to: "/schedule" },
      { from: "/plan", to: "/schedule?tab=availability" },
      { from: "/drives", to: "/sign-offs" },
      { from: "/people", to: "/school/staff" },
      { from: "/pay", to: "/money/invoices" },
      { from: "/payouts", to: "/money/instructor-pay" },
      { from: "/packages", to: "/money/packages" },
      { from: "/fleet", to: "/school/fleet" },
      { from: "/settings", to: "/school/settings" },
      { from: "/quickbooks", to: "/school/settings/integrations" },
      { from: "/portal", to: "/family" },
    ]);
  });

  it("matches the open page, including a student record and a tab", () => {
    expect(matchPage("/schedule", "")?.id).toBe("schedule-calendar");
    expect(matchPage("/schedule", "?tab=availability")?.id).toBe("schedule-availability");
    expect(matchPage("/students/s-1", "")?.id).toBe("student-detail");
    expect(matchPage("/students/s-1", "")?.nest).toBe(false);
    expect(matchPage("/school/settings/integrations", "")?.id).toBe("settings-integrations");
  });

  it("stores phone-dock slots for desk roles and the instructor order", () => {
    const today = page("today");
    const schedule = page("schedule-calendar");
    const students = page("students-enrolled");
    const signoffs = page("sign-offs");
    expect([dockSlot(today, "owner"), dockSlot(schedule, "owner"), dockSlot(students, "owner"), dockSlot(signoffs, "owner")]).toEqual([
      1, 2, 3, 4,
    ]);
    expect([
      dockSlot(today, "instructor"),
      dockSlot(schedule, "instructor"),
      dockSlot(signoffs, "instructor"),
      dockSlot(students, "instructor"),
    ]).toEqual([1, 2, 3, 4]);
    expect(dockSlot(page("my-pay"), "instructor")).toBeNull();
  });

  it("is the only file that declares routes", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const needle = "<" + "Route ";
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name === "node_modules") continue;
          walk(path);
          continue;
        }
        if (!name.endsWith(".tsx") && !name.endsWith(".ts")) continue;
        if (readFileSync(path, "utf8").includes(needle)) hits.push(path.slice(root.length + 1));
      }
    };
    walk(root);
    expect(hits).toEqual(["shell/AppRoutes.tsx"]);
    const paths = routePaths().map((route) => route.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("/");
    expect(paths).toContain("/schedule");
    expect(paths).not.toContain("/board");
  });
});
