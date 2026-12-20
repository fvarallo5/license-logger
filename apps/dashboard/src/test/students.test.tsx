import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expectClean } from "../components/kit/axe";
import { createMockClient } from "../demo/mockClient";

type Mock = ReturnType<typeof createMockClient>;
const shared = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("../lib/supabase", async () => {
  const { createMockClient: make } = await import("../demo/mockClient");
  const client = make();
  shared.client = client;
  return { supabase: client, isDemo: true, configError: null };
});

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");
const client = shared.client as Mock;

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string; __LL_DEMO_PAY__?: boolean };

/** A query builder that answers any chain with one result. */
function answer(data: unknown, error: unknown = null) {
  const chain: unknown = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === "then" ? (done: (value: unknown) => unknown) => Promise.resolve({ data, error }).then(done) : () => chain,
    },
  );
  return chain;
}

/** Replace what one table or RPC returns. Everything else still comes from the demo. */
function override(kind: "from" | "rpc", name: string, result: () => unknown) {
  const original = (client[kind] as (...args: unknown[]) => unknown).bind(client);
  vi.spyOn(client, kind as "from").mockImplementation(((target: string, ...rest: unknown[]) =>
    target === name ? result() : original(target, ...rest)) as never);
}

const pending = () => new Promise<never>(() => {});
/** A query builder that never answers. */
const hang = () =>
  new Proxy(
    {},
    {
      get: (_target, key) => (key === "then" ? () => undefined : () => hang()),
    },
  );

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

const where = () => screen.getByTestId("loc").textContent ?? "";

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  const bag = globalThis as Bag;
  delete bag.__LL_DEMO_ROLE__;
  delete bag.__LL_DEMO_PAY__;
});

afterEach(async () => {
  vi.restoreAllMocks();
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

describe("Students list", () => {
  it("shows progress, a waiting pill and the split button, with no axe violations", async () => {
    renderAt("/students");
    expect(await screen.findByText("Avery Brooks")).toBeTruthy();
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/to sign$/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Add student" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Link app student" })).toBeTruthy();
    await expectClean();
  });

  it("opens the link dialog from the split button menu", async () => {
    renderAt("/students");
    await screen.findByText("Avery Brooks");
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Link app student" }));
    expect(await screen.findByLabelText("Student code")).toBeTruthy();
  });

  it("keeps search, instructor, status and waiting in the URL, and reads them back", async () => {
    renderAt("/students");
    await screen.findByText("Avery Brooks");
    fireEvent.change(screen.getByLabelText("Search students"), { target: { value: "avery" } });
    await waitFor(() => expect(where()).toContain("q=avery"));
    expect(screen.queryByText("Jordan Castillo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Has drives waiting" }));
    await waitFor(() => expect(where()).toContain("waiting=1"));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "graduated" } });
    await waitFor(() => expect(where()).toContain("status=graduated"));
    cleanup();
    renderAt("/students?q=zzzz&waiting=1");
    expect(await screen.findByText("No Matching Students")).toBeTruthy();
    expect((screen.getByLabelText("Search students") as HTMLInputElement).value).toBe("zzzz");
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(where()).toBe("/students"));
    expect(await screen.findByText("Avery Brooks")).toBeTruthy();
  });

  it("pages in the URL", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      student_id: `x-${i}`,
      first_name: `Pat${String(i).padStart(2, "0")}`,
      last_name: "Roe",
      seat: "active",
      instructor_id: null,
      practice_hours: 1,
      night_hours: 0,
      school_hours: 0,
      hour_goal: 30,
      night_goal: 10,
      pending_drives: 0,
      last_drive_at: null,
    }));
    const original = client.rpc.bind(client);
    vi.spyOn(client, "rpc").mockImplementation(((name: string, args: unknown) =>
      name === "school_students_progress"
        ? Promise.resolve({ data: many, error: null })
        : original(name as never, args as never)) as never);
    renderAt("/students");
    await screen.findByText("Pat00 Roe");
    expect(screen.queryByText("Pat29 Roe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(where()).toContain("page=2"));
    expect(await screen.findByText("Pat29 Roe")).toBeTruthy();
    cleanup();
    renderAt("/students?page=2");
    expect(await screen.findByText("Pat29 Roe")).toBeTruthy();
  });

  it("shows Loading, Error with retry, and Empty", async () => {
    override("rpc", "school_students_progress", pending);
    renderAt("/students");
    expect(await screen.findByRole("status", { name: "Loading" })).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    override("rpc", "school_students_progress", () => Promise.resolve({ data: null, error: { message: "Boom" } }));
    renderAt("/students");
    expect(await screen.findByText("Boom")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();

    override("rpc", "school_students_progress", () => Promise.resolve({ data: [], error: null }));
    renderAt("/students");
    expect(await screen.findByText("No Students Yet")).toBeTruthy();
  });
});

describe("Student page tabs", () => {
  it("shows the six tabs for a money role and hides Billing for an instructor", async () => {
    renderAt("/students/s-1");
    await screen.findByRole("tab", { name: "Overview" });
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Drives",
      "Lessons",
      "Billing",
      "Family",
      "Documents",
    ]);
    cleanup();
    (globalThis as Bag).__LL_DEMO_ROLE__ = "instructor";
    renderAt("/students/s-1?tab=billing");
    await screen.findByRole("tab", { name: "Overview" });
    expect(screen.queryByRole("tab", { name: "Billing" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Overview" }).getAttribute("aria-selected")).toBe("true");
  });

  it("keeps the tab in the URL", async () => {
    renderAt("/students/s-1");
    fireEvent.click(await screen.findByRole("tab", { name: "Family" }));
    await waitFor(() => expect(where()).toContain("tab=family"));
  });

  it("renders every tab with data and no axe violations", async () => {
    renderAt("/students/s-1");
    expect(await screen.findByText("Total supervised driving")).toBeTruthy();
    expect(await screen.findByText("Parallel park")).toBeTruthy();
    await expectClean();
    for (const [tab, text] of [
      ["Drives", "Waiting"],
      ["Lessons", "Book a lesson"],
      ["Billing", "INV-1001"],
      ["Family", "Alex Parent"],
      ["Documents", "State log (PDF)"],
    ] as const) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
      await expectClean();
    }
  });

  it("shows the invoice amounts from cents", async () => {
    renderAt("/students/s-1?tab=billing");
    expect(await screen.findByText("$550.00")).toBeTruthy();
    expect(screen.getByText("$200.00")).toBeTruthy();
  });

  const cases = [
    {
      tab: "overview",
      target: "student_rule_progress",
      kind: "rpc",
      empty: { student_id: "s-1", rule: null, requirements: [], stages: [], all_met: false, still_needed: [] },
      emptyText: "No State Rules Found",
    },
    { tab: "drives", target: "list_drives", kind: "rpc", empty: [], emptyText: "No Drives Yet" },
    { tab: "lessons", target: "lessons", kind: "from", empty: [], emptyText: "No Lessons Yet" },
    { tab: "billing", target: "invoices", kind: "from", empty: [], emptyText: "No Invoices" },
    { tab: "family", target: "family_links", kind: "from", empty: [], emptyText: "No Family Linked" },
    { tab: "documents", target: "state_resources", kind: "rpc", empty: { links: [], checklist: [] }, emptyText: "No Official Links" },
  ] as const;

  for (const c of cases) {
    describe(`${c.tab} tab`, () => {
      const path = `/students/s-1?tab=${c.tab}`;
      const stub = (data: unknown, error: unknown = null) =>
        c.kind === "rpc" ? () => Promise.resolve({ data, error }) : () => answer(data, error);

      it("shows Loading", async () => {
        override(c.kind, c.target, c.kind === "rpc" ? pending : hang);
        renderAt(path);
        expect((await screen.findAllByRole("status", { name: "Loading" })).length).toBeGreaterThan(0);
      });

      it("shows Error with retry", async () => {
        override(c.kind, c.target, stub(null, { message: "Tab broke" }));
        renderAt(path);
        expect((await screen.findAllByText("Tab broke")).length).toBeGreaterThan(0);
        expect(screen.getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
      });

      it("shows Empty", async () => {
        override(c.kind, c.target, stub(c.empty));
        renderAt(path);
        expect((await screen.findAllByText(c.emptyText)).length).toBeGreaterThan(0);
        const panel = screen.getByRole("tabpanel");
        await expectClean(panel);
      });
    });
  }

  it("filters drives and keeps the filter in the URL", async () => {
    renderAt("/students/s-1?tab=drives");
    const panel = await screen.findByRole("tabpanel");
    await within(panel).findByRole("button", { name: "Signed" });
    fireEvent.click(within(panel).getByRole("button", { name: "Signed" }));
    await waitFor(() => expect(where()).toContain("drives=signed"));
    expect(await within(panel).findByText("No Matching Drives")).toBeTruthy();
  });

  it("explains an export that isn't switched on without naming it", async () => {
    renderAt("/students/s-1");
    fireEvent.click(await screen.findByRole("button", { name: "Export state log" }));
    const note = await screen.findByText(/isn't switched on yet/);
    expect(note.textContent).not.toMatch(/export-report|function/i);
    fireEvent.click(screen.getByRole("tab", { name: "Documents" }));
    fireEvent.click(await screen.findByRole("button", { name: "CSV" }));
    expect(await screen.findByText(/isn't switched on yet/)).toBeTruthy();
  });
});
