import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import axe from "axe-core";
import { createMockClient } from "../demo/mockClient";
import { t } from "../l10n/t";
import { applyTheme } from "../lib/theme";
import type { Membership, Role } from "../lib/types";
import { railEntries } from "../shell/pages";
import "../styles/tokens.css";
import "../styles.css";
import "../styles/rail.css";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");
const { DeskShell } = await import("../shell/Shell");

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string; __LL_DEMO_PAY__?: boolean };

function setRole(role?: Role, pay = false) {
  const bag = globalThis as Bag;
  if (!role) {
    delete bag.__LL_DEMO_ROLE__;
    delete bag.__LL_DEMO_PAY__;
    return;
  }
  bag.__LL_DEMO_ROLE__ = role;
  bag.__LL_DEMO_PAY__ = pay;
}

afterEach(async () => {
  setRole();
  localStorage.removeItem("ll-theme");
  cleanup();
  document.documentElement.dataset.theme = "light";
  await new Promise((r) => setTimeout(r, 20));
});

function Loc() {
  const loc = useLocation();
  return (
    <div data-testid="loc" hidden>
      {loc.pathname + loc.search}
    </div>
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <Loc />
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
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

function member(role: Role, id: string, name: string, access: Record<string, boolean> = {}): Membership {
  return { school_id: id, user_id: "u", role, access, schools: { ...school, id, name } };
}

async function visibleRail(): Promise<string[]> {
  const nav = await screen.findByRole("navigation", { name: "Main" });
  return within(nav)
    .getAllByRole("link")
    .map((link) => link.querySelector(".rail-label")?.textContent ?? "");
}

describe("shell rail", () => {
  it("renders the registry rail for each role", async () => {
    const cases: { role: Role; pay?: boolean }[] = [
      { role: "owner" },
      { role: "admin" },
      { role: "front_desk" },
      { role: "front_desk", pay: true },
      { role: "instructor" },
    ];
    for (const item of cases) {
      cleanup();
      setRole(item.role, item.pay);
      renderAt("/");
      const access: Record<string, boolean> = item.pay ? { pay: true } : {};
      const expected = railEntries(member(item.role, "s1", "North", access))
        .filter((entry) => !entry.foot)
        .map((entry) => t(entry.labelKey));
      expect(await visibleRail()).toEqual(expected);
      expect(screen.queryByText(/Family portal/i)).toBeNull();
      const help = screen.getByRole("link", { name: "Help" });
      expect(help.closest(".rail-foot")).toBeTruthy();
    }
  });

  it("shows nest tabs and keeps the parent rail lit", async () => {
    renderAt("/money/packages");
    const tabs = await screen.findByRole("tablist", { name: "Money" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Invoices", "Packages", "Instructor Pay"]);
    expect(within(tabs).getByRole("tab", { name: "Packages" }).getAttribute("aria-selected")).toBe("true");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Money" }).getAttribute("aria-current")).toBe("page");
  });

  it("moves nest tabs with the arrow keys, Home, and End", async () => {
    renderAt("/schedule");
    const tabs = await screen.findByRole("tablist", { name: "Schedule" });
    const calendar = within(tabs).getByRole("tab", { name: "Calendar" });
    calendar.focus();
    fireEvent.keyDown(calendar, { key: "ArrowRight" });
    await waitFor(() => {
      const list = screen.getByRole("tablist", { name: "Schedule" });
      expect(
        within(list)
          .getByRole("tab", { name: /Requests/ })
          .getAttribute("aria-selected"),
      ).toBe("true");
    });
    const requests = screen.getByRole("tab", { name: /Requests/ });
    fireEvent.keyDown(requests, { key: "End" });
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Availability" }).getAttribute("aria-selected")).toBe("true");
    });
    fireEvent.keyDown(screen.getByRole("tab", { name: "Availability" }), { key: "Home" });
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Calendar" }).getAttribute("aria-selected")).toBe("true");
    });
    expect(screen.getByTestId("loc").textContent).toBe("/schedule");
  });

  it("gives instructors Schedule on the rail and My Schedule on the page", async () => {
    setRole("instructor");
    renderAt("/schedule");
    expect(await screen.findByRole("heading", { name: "My Schedule" })).toBeTruthy();
    const tabs = screen.getByRole("tablist", { name: "Schedule" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Calendar", "Availability"]);
    expect(
      within(screen.getByRole("navigation", { name: "Main" }))
        .getByRole("link", { name: "Schedule" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("shows No Access without leaving the URL", async () => {
    setRole("instructor");
    renderAt("/school/settings");
    expect(await screen.findByRole("heading", { name: "No Access" })).toBeTruthy();
    expect(screen.getByTestId("loc").textContent).toBe("/school/settings");
    expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull();
  });

  it("redirects every old path", async () => {
    const cases: [string, string][] = [
      ["/board", "/schedule"],
      ["/plan", "/schedule?tab=availability"],
      ["/drives", "/sign-offs"],
      ["/people", "/school/staff"],
      ["/pay", "/money/invoices"],
      ["/payouts", "/money/instructor-pay"],
      ["/packages", "/money/packages"],
      ["/fleet", "/school/fleet"],
      ["/settings", "/school/settings"],
      ["/quickbooks", "/school/settings/integrations"],
      ["/portal", "/family"],
    ];
    for (const [from, to] of cases) {
      cleanup();
      renderAt(from);
      await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe(to));
    }
  });

  it("puts the school switcher, theme, and sign out in the account menu", async () => {
    localStorage.setItem("ll-theme", "system");
    const first = member("owner", "s1", "North Loop Driving");
    const second = member("admin", "s2", "South Desk");
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <DeskShell current={first} memberships={[first, second]} email="dana@example.com" name="Dana Whitfield" selectSchool={onSelect}>
          <p>Desk</p>
        </DeskShell>
      </MemoryRouter>,
    );
    expect(screen.getByRole("combobox", { name: "School" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    const menu = screen.getByRole("group", { name: "Account" });
    expect(within(menu).getByText("Dana Whitfield")).toBeTruthy();
    expect(within(menu).getByText("Owner")).toBeTruthy();
    fireEvent.change(within(menu).getByRole("combobox", { name: "Switch school" }), { target: { value: "s2" } });
    expect(onSelect).toHaveBeenCalledWith("s2");
    expect(within(menu).getByRole("button", { name: "Auto" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(menu).getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(within(menu).getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("passes axe on the shell in light and dark", async () => {
    renderAt("/");
    await screen.findByRole("navigation", { name: "Main" });
    for (const theme of ["light", "dark"] as const) {
      applyTheme(theme);
      const result = await axe.run(document.body, { resultTypes: ["violations"] });
      const summary = result.violations
        .map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(" ")).join(" | ")}`)
        .join("\n");
      expect(summary, theme).toBe("");
    }
  });
});
