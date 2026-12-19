import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

afterEach(() => cleanup());

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Desk nav (audit)", () => {
  it("exposes skip link and main landmark", async () => {
    renderAt("/schedule");
    await screen.findByRole("heading", { name: "Schedule" });
    expect(screen.getByRole("link", { name: "Skip to content" })).toBeTruthy();
    expect(document.getElementById("main")).toBeTruthy();
  });

  it("opens the calendar at /schedule", async () => {
    renderAt("/schedule");
    expect(await screen.findByRole("heading", { name: "Schedule" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Calendar" })).toBeTruthy();
  });

  it("keeps QuickBooks and the family portal out of the staff menu", async () => {
    renderAt("/schedule");
    await screen.findByRole("heading", { name: "Schedule" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav.textContent || "").not.toMatch(/QuickBooks|Family portal/);
  });

  it("keeps the main nav in the rail", async () => {
    renderAt("/schedule");
    await screen.findByRole("heading", { name: "Schedule" });
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Quick" })).toBeNull();
  });
});
