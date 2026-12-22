import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Membership, Role } from "../lib/types";
import { canOpen, hrefFor, PAGES, type Page } from "../shell/pages";
// The walker is plain JavaScript so the screenshot script runs without a bundler.
// @ts-expect-error no declaration file for the plain script
import { SHOT_PAGES, SHOT_ROLES, demoCanOpen } from "../../scripts/registry-pages.mjs";

type ShotPage = { id: string; href: string };

const ROLES: Role[] = ["owner", "admin", "front_desk", "instructor"];

function hrefOf(page: Page): string {
  return page.id === "student-detail" ? "/students/s-1" : hrefFor(page);
}

/** Demo front desk: students on, pay off. Matches scripts/registry-pages.mjs. */
function member(role: Role): Membership {
  const access: Record<string, boolean> = role === "front_desk" ? { students: true } : {};
  return {
    school_id: "s1",
    user_id: "u",
    role,
    access,
    schools: {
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
    },
  };
}

describe("screenshot registry", () => {
  it("walks every registry page for the demo role gates", () => {
    const shots = SHOT_PAGES as ShotPage[];
    expect(SHOT_ROLES).toEqual(ROLES);
    expect(shots.map((page) => page.id)).toEqual(PAGES.map((page) => page.id));
    for (const page of PAGES) {
      const shot = shots.find((item) => item.id === page.id);
      expect(shot?.href, page.id).toBe(hrefOf(page));
      for (const role of ROLES) {
        expect(demoCanOpen(shot, role), `${page.id} ${role}`).toBe(canOpen(page, member(role)));
      }
    }
  });

  it("has one Playwright spec per menu group", () => {
    const rails = [...new Set(PAGES.filter((page) => page.nest !== false).map((page) => page.rail))].sort();
    const specs = readdirSync("e2e/groups")
      .filter((name) => name.endsWith(".mjs") && name !== "lib.mjs")
      .map((name) => name.replace(/\.mjs$/, ""))
      .sort();
    expect(specs).toEqual(rails);
  });
});
