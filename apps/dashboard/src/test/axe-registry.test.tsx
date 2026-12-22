import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { createMockClient } from "../demo/mockClient";
import type { Role } from "../lib/types";
import { applyTheme, type ThemeMode } from "../lib/theme";
import { hrefFor, PAGES, type Page } from "../shell/pages";
import "../styles/tokens.css";
import "../styles.css";
import "../styles/rail.css";
import "../styles/kit.css";
import "../styles/schedule.css";
import "../styles/family.css";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string };

function hrefOf(page: Page): string {
  return page.id === "student-detail" ? "/students/s-1" : hrefFor(page);
}

function setRole(role: Role) {
  const bag = globalThis as Bag;
  if (role === "owner") delete bag.__LL_DEMO_ROLE__;
  else bag.__LL_DEMO_ROLE__ = role;
}

afterEach(async () => {
  setRole("owner");
  localStorage.removeItem("ll-theme");
  cleanup();
  document.documentElement.dataset.theme = "light";
  await new Promise((resolve) => setTimeout(resolve, 20));
});

describe("registry axe", () => {
  it("has no serious or critical issues on every page in light and dark", async () => {
    const problems: string[] = [];
    for (const theme of ["light", "dark"] as const) {
      for (const page of PAGES) {
        cleanup();
        const role: Role = page.roles.includes("owner") ? "owner" : "instructor";
        setRole(role);
        applyTheme(theme satisfies ThemeMode);
        localStorage.setItem("ll-theme", theme);
        render(
          <MemoryRouter initialEntries={[hrefOf(page)]}>
            <SessionProvider>
              <App />
            </SessionProvider>
          </MemoryRouter>,
        );
        await screen.findByRole("heading", { level: 1 }, { timeout: 10000 });
        const result = await axe.run(document.body, { resultTypes: ["violations"] });
        const bad = result.violations.filter((item) => item.impact === "serious" || item.impact === "critical");
        for (const item of bad) {
          const nodes = item.nodes
            .slice(0, 2)
            .map((node) => node.target.join(" "))
            .join("; ");
          problems.push(`${theme} ${page.id} ${item.impact} ${item.id}: ${item.help} [${nodes}]`);
        }
      }
    }
    expect(problems).toEqual([]);
  }, 180000);
});
