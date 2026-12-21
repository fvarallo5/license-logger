import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OfflineBanner } from "../components/PwaChrome";
import { expectClean } from "../components/kit/axe";
import { PageHeader } from "../components/kit/PageHeader";
import { enqueueMutation } from "../lib/offline";
import type { Membership, Role } from "../lib/types";
import { PhoneDock } from "./PhoneDock";
import { PAGES, dockEntries, railEntries } from "./pages";

afterEach(() => {
  cleanup();
  globalThis.__LL_OFFLINE_MEM__ = undefined;
});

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

function member(role: Role): Membership {
  return { school_id: school.id, user_id: "u", role, access: {}, schools: school };
}

function dock(role: Role, path = "/") {
  const current = member(role);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PhoneDock
        current={current}
        memberships={[current]}
        entries={railEntries(current)}
        display="Dana Whitfield"
        email="dana@example.com"
        signOffs={3}
        theme="system"
        setTheme={() => {}}
        selectSchool={() => {}}
        familyView={false}
        onSignOut={() => {}}
      />
    </MemoryRouter>,
  );
}

describe("phone dock", () => {
  it("lists four pages for the desk and for instructors, in the UX plan order", () => {
    expect(dockEntries(member("owner")).map((entry) => entry.label)).toEqual(["Today", "Schedule", "Students", "Sign-Offs"]);
    expect(dockEntries(member("instructor")).map((entry) => entry.label)).toEqual(["Today", "My Schedule", "Sign-Offs", "My Students"]);
  });

  it("renders the dock with a labelled badge, a More button and no axe violations", async () => {
    const { container } = dock("owner");
    expect(screen.getByRole("link", { name: "Sign-Offs, 3 waiting" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Today" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
    await expectClean(container);
  });

  it("opens More with the rest of the menu, theme and sign out, and closes on Escape", async () => {
    const { container } = dock("owner");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog", { name: "More" });
    expect(sheet.textContent).toContain("Money");
    expect(sheet.textContent).toContain("Settings");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dark" })).toBeTruthy();
    await expectClean(container);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("desktop-only note", () => {
  it("is only in the DOM for pages marked desktopOnly (CSS shows it on phones)", () => {
    expect(PAGES.filter((page) => page.desktopOnly).map((page) => page.id)).toEqual([
      "money-instructor-pay",
      "cars-lots",
      "settings-integrations",
    ]);
    render(
      <MemoryRouter initialEntries={["/money/instructor-pay"]}>
        <PageHeader title="Instructor Pay" />
      </MemoryRouter>,
    );
    // No session in this test, so the registry match is skipped: the note stays out.
    expect(screen.queryByText("Open on a computer for the full experience")).toBeNull();
  });
});

describe("offline banner", () => {
  it("shows when the browser goes offline and hides when it is back", () => {
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    const online = vi.spyOn(navigator, "onLine", "get");
    act(() => {
      online.mockReturnValue(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status").textContent).toContain("You're offline");
    act(() => {
      online.mockReturnValue(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).toBeNull();
    online.mockRestore();
  });

  it("counts queued lesson marks", async () => {
    globalThis.__LL_OFFLINE_MEM__ = new Map();
    render(<OfflineBanner />);
    await act(async () => {
      await enqueueMutation({ type: "mark_lesson", payload: { lessonId: "l1", status: "taught" } });
    });
    expect(screen.getByRole("status").textContent).toContain("1 lesson mark waiting to send");
    await act(async () => {
      await enqueueMutation({ type: "mark_lesson", payload: { lessonId: "l2", status: "taught" } });
    });
    expect(screen.getByRole("status").textContent).toContain("2 lesson marks waiting to send");
  });
});

describe("security headers", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const headers = readFileSync(join(root, "public/_headers"), "utf8");
  const csp = headers.split("\n").find((line) => line.trim().startsWith("Content-Security-Policy:")) ?? "";

  it("enforces the CSP instead of reporting", () => {
    expect(csp).not.toBe("");
    expect(headers).not.toContain("Report-Only");
  });

  it("keeps frame-ancestors none and allows the map tile host", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://*.basemaps.cartocdn.com");
    expect(csp).toContain("object-src 'none'");
  });

  it("does not block pinch zoom", () => {
    const html = readFileSync(join(root, "index.html"), "utf8");
    expect(html).not.toMatch(/user-scalable\s*=\s*no|maximum-scale/);
    expect(readFileSync(join(root, "src/main.tsx"), "utf8")).not.toContain("gesturestart");
  });
});
