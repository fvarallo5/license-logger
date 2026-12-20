import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { demo } from "../demo/data";
import { createMockClient } from "../demo/mockClient";
import { expectClean } from "../components/kit/axe";
import { ATTENTION_KINDS, attentionRoute, attentionTotal, signOffCount, type AttentionKind } from "../lib/attention";
import { dayBounds, formatTime } from "../lib/time";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & {
  __LL_DEMO_ROLE__?: string;
  __LL_DEMO_PAY__?: boolean;
  __LL_ATTENTION_CALLS__?: number;
  __LL_ATTENTION_ROWS__?: Record<string, unknown>[] | null;
};

const OFF_DAY_IDS = ["l-yday", "l-tmrw"];

function dropOffDayLessons() {
  for (const id of OFF_DAY_IDS) {
    const index = demo.lessons.findIndex((lesson) => lesson.id === id);
    if (index >= 0) demo.lessons.splice(index, 1);
  }
}

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  const bag = globalThis as Bag;
  delete bag.__LL_DEMO_ROLE__;
  delete bag.__LL_DEMO_PAY__;
  delete bag.__LL_ATTENTION_ROWS__;
  bag.__LL_ATTENTION_CALLS__ = 0;
  dropOffDayLessons();
});

afterEach(async () => {
  cleanup();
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

const PREFIX: Record<AttentionKind, string> = {
  car_due: "/school/fleet?car=",
  drive_waiting_family: "/sign-offs?drive=",
  drive_waiting_school: "/sign-offs?drive=",
  invoice_overdue: "/money/invoices?invoice=",
  lesson_no_car: "/?panel=lesson&lesson=",
  lesson_unmarked: "/?panel=lesson&lesson=",
  request_new: "/schedule?tab=requests&request=",
  staff_license_expiring: "/school/staff?member=",
  student_milestone: "/students/",
};

describe("Today", () => {
  it("shares one count across the bell, the subtitle, and the sign-offs badge", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
    await screen.findByRole("heading", { name: "Needs Attention" });
    const bell = await screen.findByRole("button", { name: /Needs attention, \d+/ });
    const bellCount = Number(bell.getAttribute("aria-label")?.match(/(\d+)/)?.[1]);
    const subtitle = screen.getByText(/need you/);
    const need = Number(subtitle.textContent?.match(/(\d+) need you/)?.[1]);
    const school = Number(screen.getByTestId("kpi-school").textContent);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const signoffs = within(nav).getByRole("link", { name: /Sign-Offs, \d+ waiting/ });
    const badge = Number(signoffs.getAttribute("aria-label")?.match(/(\d+)/)?.[1]);
    expect(bellCount).toBe(need);
    expect(badge).toBe(school);
    expect(bellCount).toBeGreaterThan(badge);
    expect(screen.queryByTestId("calendar-map-split")).toBeNull();
    expect(screen.getByTestId("attention-see-all").getAttribute("href")).toBe("/attention");
    expect(screen.getByTestId("bell-count").textContent).toBe(String(bellCount));
  });

  it("opens the page or panel for every kind", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Needs Attention" });
    const seen = new Map<string, string>();
    for (const link of screen.getAllByTestId("attention-action")) {
      const kind = link.getAttribute("data-kind") ?? "";
      seen.set(kind, link.getAttribute("href") ?? "");
    }
    fireEvent.click(screen.getByTestId("attention-see-all"));
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/attention"));
    await screen.findByRole("heading", { level: 1, name: "Needs Attention" });
    await waitFor(() => expect(document.querySelector('[data-kind="invoice_overdue"]')).toBeTruthy());
    await expectClean();
    for (const link of screen.getAllByTestId("attention-action")) {
      const kind = link.getAttribute("data-kind") ?? "";
      if (!seen.has(kind)) seen.set(kind, link.getAttribute("href") ?? "");
    }
    expect([...seen.keys()].sort()).toEqual([...ATTENTION_KINDS].sort());
    for (const kind of ATTENTION_KINDS) {
      expect(seen.get(kind), kind).toContain(PREFIX[kind]);
      expect(attentionRoute({ id: "", kind, entity: "", entityId: "x", args: {}, happenedAt: "", severity: "medium" })).toContain(
        PREFIX[kind].split("x")[0],
      );
    }
    const mark = screen.getAllByTestId("attention-action").find((link) => link.getAttribute("data-kind") === "lesson_unmarked");
    if (!mark) throw new Error("missing lesson_unmarked action");
    fireEvent.click(mark);
    expect(await screen.findByRole("dialog", { name: "Lesson" })).toBeTruthy();
    expect(screen.getByTestId("loc").textContent).toMatch(/panel=lesson/);
  });

  it("opens an unmarked lesson from yesterday and a car-less lesson from tomorrow", async () => {
    const zone = "America/Chicago";
    const { start, end } = dayBounds(new Date(), zone);
    const yesterday = new Date(start.getTime() - 3 * 60 * 60 * 1000);
    const tomorrow = new Date(end.getTime() + 3 * 60 * 60 * 1000);
    const schoolId = demo.school;
    demo.lessons.push(
      {
        id: "l-yday",
        school_id: schoolId,
        student_id: "s-1",
        instructor_id: "u-2",
        car_id: "car-1",
        start_at: yesterday.toISOString(),
        end_at: new Date(yesterday.getTime() + 60 * 60 * 1000).toISOString(),
        kind: "btw",
        status: "booked",
        name: "",
        meet: "lot",
        topic: "Unmarked",
      },
      {
        id: "l-tmrw",
        school_id: schoolId,
        student_id: "s-2",
        instructor_id: "u-3",
        car_id: "car-2",
        start_at: tomorrow.toISOString(),
        end_at: new Date(tomorrow.getTime() + 60 * 60 * 1000).toISOString(),
        kind: "btw",
        status: "booked",
        name: "",
        meet: "pickup",
        topic: "No car",
      },
    );
    (globalThis as Bag).__LL_ATTENTION_ROWS__ = [
      {
        kind: "lesson_unmarked",
        entity: "lessons",
        entity_id: "l-yday",
        happened_at: new Date().toISOString(),
        severity: "high",
        args: { student_id: "s-1", first_name: "Jordan", last_name: "Castillo", instructor_id: "u-2" },
      },
      {
        kind: "lesson_no_car",
        entity: "lessons",
        entity_id: "l-tmrw",
        happened_at: new Date(Date.now() - 60_000).toISOString(),
        severity: "high",
        args: { student_id: "s-2", first_name: "Maya", last_name: "Chen", instructor_id: "u-3" },
      },
    ];
    renderAt("/");
    await screen.findByRole("heading", { name: "Needs Attention" });
    const openKind = async (kind: string, id: string, student: string, when: Date) => {
      const link = screen.getAllByTestId("attention-action").find((row) => row.getAttribute("data-kind") === kind);
      if (!link) throw new Error(`missing ${kind} action`);
      fireEvent.click(link);
      const dialog = await screen.findByRole("dialog", { name: "Lesson" });
      await waitFor(() => {
        expect(screen.getByTestId("open-lesson").getAttribute("data-lesson-id")).toBe(id);
      });
      expect(within(dialog).getByText(student)).toBeTruthy();
      expect(dialog.textContent).toContain(formatTime(when, zone));
      expect(within(dialog).getByRole("button", { name: "Mark taught" })).toBeTruthy();
      expect(within(dialog).queryByText("This lesson is not on today's list.")).toBeNull();
    };
    await openKind("lesson_unmarked", "l-yday", "Jordan Castillo", yesterday);
    await openKind("lesson_no_car", "l-tmrw", "Maya Chen", tomorrow);
  });

  it("closes the bell after a row action", async () => {
    renderAt("/");
    const bell = await screen.findByRole("button", { name: /Needs attention, \d+/ });
    fireEvent.click(bell);
    const pop = await screen.findByRole("dialog", { name: "Needs Attention" });
    const action = within(pop).getAllByTestId("attention-action")[0];
    if (!action) throw new Error("missing bell action");
    fireEvent.click(action);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Needs Attention" })).toBeNull());
  });

  it("refreshes the shared read when the window gains focus", async () => {
    renderAt("/");
    await screen.findByRole("heading", { name: "Today" });
    const bag = globalThis as Bag;
    const before = bag.__LL_ATTENTION_CALLS__ ?? 0;
    fireEvent.focus(window);
    await waitFor(() => expect(bag.__LL_ATTENTION_CALLS__ ?? 0).toBeGreaterThan(before));
  });

  it("passes axe for the owner, the front desk, and an instructor", async () => {
    const bag = globalThis as Bag;
    for (const role of [undefined, "front_desk", "instructor"] as const) {
      cleanup();
      if (role) bag.__LL_DEMO_ROLE__ = role;
      else delete bag.__LL_DEMO_ROLE__;
      renderAt("/");
      expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
      await screen.findByRole("heading", { name: "Needs Attention" });
      await expectClean();
    }
  });

  it("keeps the bell total equal to the sum of the count rows", () => {
    const counts = [
      { kind: "drive_waiting_school", total: 1 },
      { kind: "invoice_overdue", total: 1 },
    ];
    expect(attentionTotal(counts)).toBe(2);
    expect(signOffCount(counts)).toBe(1);
  });
});
