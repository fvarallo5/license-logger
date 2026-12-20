import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: String(query).includes("min-width: 900"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});
afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

function renderSchedule() {
  return render(
    <MemoryRouter initialEntries={["/schedule"]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Calendar and map", () => {
  it("shows the day lanes beside the map", async () => {
    renderSchedule();
    const split = await screen.findByTestId("calendar-map-split");
    expect(within(split).getByTestId("schedule-day")).toBeTruthy();
    expect(await screen.findByRole("application", { name: "Lessons map" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Map" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens a lesson in the side panel", async () => {
    renderSchedule();
    const lesson = await screen.findByRole("button", { name: /Jordan Castillo/ });
    fireEvent.click(lesson);
    const panel = await screen.findByRole("dialog", { name: "Jordan Castillo" });
    expect(within(panel).getByRole("button", { name: "Mark taught" })).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "Open student" }).getAttribute("href")).toBe("/students/s-1");
  });

  it("switches to week and month", async () => {
    renderSchedule();
    await screen.findByTestId("schedule-day");
    fireEvent.click(screen.getByRole("tab", { name: "Week" }));
    expect(await screen.findByTestId("schedule-week")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Week" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Month" }));
    expect(await screen.findByTestId("schedule-month")).toBeTruthy();
  });
});
