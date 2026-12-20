import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("Calendar + map split", () => {
  it("renders on Schedule with calendar and map panes", async () => {
    render(
      <MemoryRouter initialEntries={["/schedule"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    const split = await screen.findByTestId("calendar-map-split");
    expect(within(split).getByRole("region", { name: "Calendar pane" })).toBeTruthy();
    expect(within(split).getByRole("region", { name: "Map pane" })).toBeTruthy();
    expect(within(split).getByRole("heading", { name: "Map" })).toBeTruthy();
  });

  it("loads day FullCalendar and selects a lesson block", async () => {
    render(
      <MemoryRouter initialEntries={["/schedule"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    const split = await screen.findByTestId("calendar-map-split");
    expect(within(split).getByRole("button", { name: "Week" })).toBeTruthy();
    expect(within(split).getByRole("button", { name: "Month" })).toBeTruthy();
    // Board reloads lessons once, which remounts the split back to week. Keep choosing Day.
    await waitFor(
      () => {
        const current = screen.getByTestId("calendar-map-split");
        const day = within(current).getByRole("button", { name: "Day" });
        if (day.getAttribute("aria-pressed") !== "true") fireEvent.click(day);
        expect(within(current).getByTestId("lesson-calendar-grid")).toBeTruthy();
      },
      { timeout: 8000 },
    );

    await waitFor(() => expect(document.querySelectorAll(".fc-event").length).toBeGreaterThan(0), { timeout: 8000 });
    fireEvent.click(document.querySelectorAll(".fc-event")[0]);
    await waitFor(() => expect(screen.getByText(/Open on Board/i)).toBeTruthy());
  }, 20000);

  it("Board week view uses day strip (option D) and selects a card", async () => {
    render(
      <MemoryRouter initialEntries={["/board"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId("calendar-map-split");
    // Board defaults to week → strip
    const strip = await screen.findByTestId("week-strip-view", {}, { timeout: 8000 });
    expect(strip).toBeTruthy();
    const dayTabs = strip.querySelectorAll('[role="tab"]');
    expect(dayTabs.length).toBe(7);
    // Today should be selected by default when in current week
    expect(strip.querySelector('[role="tab"][aria-selected="true"]')).toBeTruthy();
    await waitFor(() => expect(strip.querySelectorAll(".ll-week-d-card").length).toBeGreaterThan(0), { timeout: 5000 });
    fireEvent.click(strip.querySelectorAll(".ll-week-d-card")[0]);
    await waitFor(() => expect(strip.querySelector(".ll-week-d-card.is-on")).toBeTruthy());
    expect(screen.getByText(/Open on Board/i)).toBeTruthy();
  });
});
