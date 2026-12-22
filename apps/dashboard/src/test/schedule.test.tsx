import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";
import { expectClean } from "../components/kit/axe";
import { pendingCount } from "../lib/offline";
import "../styles/schedule.css";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string };

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  delete (globalThis as Bag).__LL_DEMO_ROLE__;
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
  delete (globalThis as Bag).__LL_DEMO_ROLE__;
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Schedule actions", () => {
  it("sorts a lane by start and labels blocked time", async () => {
    renderAt("/schedule");
    await screen.findByRole("button", { name: /Jordan Castillo/ }, { timeout: 8000 });
    const lane = document.querySelector('[data-lane="u-2"]');
    expect(lane).toBeTruthy();
    const starts = [...(lane?.querySelectorAll("[data-start]") ?? [])].map((node) => node.getAttribute("data-start") ?? "");
    expect(starts).toEqual([...starts].sort());
    expect(starts.length).toBeGreaterThan(1);
    expect(lane?.querySelector(".sched-event.is-block")?.textContent).toMatch(/Blocked time/);
    expect(screen.getAllByRole("button", { name: "Today" })).toHaveLength(1);
  });

  it("shows an instructor only their own lessons and no instructor filter", async () => {
    (globalThis as Bag).__LL_DEMO_ROLE__ = "instructor";
    renderAt("/schedule");
    expect(await screen.findByRole("heading", { name: "My Schedule" })).toBeTruthy();
    await screen.findByRole("button", { name: /Jordan Castillo/ });
    expect(screen.queryByLabelText("Filter by instructor")).toBeNull();
    expect(screen.queryByRole("button", { name: /Maya Chen/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Requests/ })).toBeNull();
  });

  it("books a lesson from an empty slot", async () => {
    renderAt("/schedule");
    const day = await screen.findByTestId("schedule-day");
    const before = document.querySelectorAll(".sched-event").length;
    const slot = within(day).getAllByRole("button", { name: /^Open / })[0];
    fireEvent.click(slot);
    await screen.findByRole("dialog", { name: "Open Slot" });
    fireEvent.click(screen.getByRole("button", { name: "Book lesson" }));
    const book = await screen.findByRole("dialog", { name: "Book Lesson" });
    fireEvent.click(within(book).getByRole("button", { name: "Book" }));
    await waitFor(() => expect(document.querySelectorAll(".sched-event").length).toBeGreaterThan(before));
  });

  it("blocks time from an empty slot", async () => {
    renderAt("/schedule");
    await screen.findByTestId("schedule-day");
    const before = document.querySelectorAll(".sched-event.is-block").length;
    const day = await screen.findByTestId("schedule-day");
    fireEvent.click(within(day).getAllByRole("button", { name: /^Open / })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Block time" }));
    const block = await screen.findByRole("dialog", { name: "Block Time" });
    fireEvent.change(within(block).getByLabelText("Reason"), { target: { value: "Shop" } });
    fireEvent.click(within(block).getByRole("button", { name: "Block" }));
    await waitFor(() => expect(document.querySelectorAll(".sched-event.is-block").length).toBeGreaterThan(before));
    expect(screen.getByText("Shop")).toBeTruthy();
  });

  it("reassigns a lesson from the side panel", async () => {
    renderAt("/schedule");
    fireEvent.click(await screen.findByRole("button", { name: /Maya Chen/ }));
    const panel = await screen.findByRole("dialog", { name: "Maya Chen" });
    fireEvent.click(within(panel).getByRole("button", { name: "Reassign" }));
    const dialog = await screen.findByRole("dialog", { name: "Reassign Lesson" });
    fireEvent.change(within(dialog).getByLabelText("New instructor"), { target: { value: "u-2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(screen.getByRole("dialog", { name: "Maya Chen" })).getByText(/Marcus Reed/)).toBeTruthy());
  });

  it("queues mark taught while offline", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    renderAt("/schedule");
    fireEvent.click(await screen.findByRole("button", { name: /Jordan Castillo/ }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Jordan Castillo" })).getByRole("button", { name: "Mark taught" }));
    const picker = await screen.findByRole("dialog", { name: "Skills Practiced" });
    fireEvent.click(within(picker).getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Waiting to sync one change")).toBeTruthy();
    expect(await pendingCount()).toBe(1);
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  });

  it("queues the chosen skills with the mark", async () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    renderAt("/schedule");
    fireEvent.click(await screen.findByRole("button", { name: /Jordan Castillo/ }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Jordan Castillo" })).getByRole("button", { name: "Mark taught" }));
    const picker = await screen.findByRole("dialog", { name: "Skills Practiced" });
    fireEvent.click(within(picker).getByRole("button", { name: "Parallel parking" }));
    fireEvent.click(within(picker).getByRole("button", { name: "Lane changes" }));
    fireEvent.click(within(picker).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Waiting to sync one change")).toBeTruthy();
    const queued = globalThis.__LL_OFFLINE_MEM__?.get("ll-desk-mutation-queue-v1") as { payload: { skillIds?: string[] } }[];
    expect(queued[0]?.payload.skillIds).toEqual(["sk-parallel", "sk-lane"]);
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  });

  it("passes axe on the calendar", async () => {
    const { container } = renderAt("/schedule");
    await screen.findByRole("button", { name: /Jordan Castillo/ }, { timeout: 8000 });
    const map = screen.getByRole("button", { name: "Map" });
    if (map.getAttribute("aria-pressed") === "true") fireEvent.click(map);
    await expectClean(container);
  });
});
