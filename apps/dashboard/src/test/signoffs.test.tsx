import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { demo } from "../demo/data";
import { createMockClient } from "../demo/mockClient";
import { expectClean } from "../components/kit/axe";
import { parseSignOffFilter, scopeForFilter, signMany } from "../lib/signoffs";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string; __LL_DEMO_PAY__?: boolean };

const LESSONS = ["d-0", "d-3", "d-6"];
let snapshot: string[] = [];

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  delete (globalThis as Bag).__LL_DEMO_ROLE__;
  snapshot = demo.tables.drives.map((d) => String(d.status));
});

afterEach(async () => {
  cleanup();
  demo.tables.drives.forEach((d, i) => {
    d.status = snapshot[i] ?? "pending";
  });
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

const statusOf = (id: string) => demo.tables.drives.find((d) => d.id === id)?.status;

async function openMenu(rowText: RegExp) {
  const buttons = await screen.findAllByRole("button", { name: rowText });
  fireEvent.click(buttons[0]);
  return screen.findByRole("menu");
}

describe("signoffs helpers", () => {
  it("maps filters to scopes", () => {
    expect(parseSignOffFilter(null)).toBe("school");
    expect(parseSignOffFilter("family")).toBe("family");
    expect(parseSignOffFilter("junk")).toBe("school");
    expect(scopeForFilter("school")).toEqual({ kind: "lesson" });
    expect(scopeForFilter("family")).toEqual({ kind: "practice" });
    expect(scopeForFilter("all")).toEqual({});
  });

  it("signs one drive per call and reports failures", async () => {
    const calls: string[] = [];
    const progress: number[] = [];
    const result = await signMany(
      ["a", "b", "c"],
      async (id) => {
        calls.push(id);
        if (id === "b") throw new Error("Already signed");
      },
      (done) => progress.push(done),
    );
    expect(calls).toEqual(["a", "b", "c"]);
    expect(progress).toEqual([1, 2, 3]);
    expect(result.signed).toEqual(["a", "c"]);
    expect(result.failed).toEqual([{ id: "b", message: "Already signed" }]);
  });
});

describe("Sign-Offs page", () => {
  it("lists lesson drives first, switches filters, and passes axe", async () => {
    const { container } = renderAt("/sign-offs");
    expect(await screen.findByRole("heading", { level: 1, name: "Sign-Offs" })).toBeTruthy();
    await screen.findAllByRole("button", { name: /^Sign$/ });
    expect(screen.getAllByRole("button", { name: /^Sign$/ })).toHaveLength(LESSONS.length);
    expect(screen.queryByText("Family signs")).toBeNull();
    expect(screen.getByRole("button", { name: /Waiting on school/ }).getAttribute("aria-pressed")).toBe("true");
    await expectClean(container);

    fireEvent.click(screen.getByRole("button", { name: "Waiting on family" }));
    await screen.findAllByRole("button", { name: "Remind family" });
    expect(screen.queryByRole("button", { name: /^Sign$/ })).toBeNull();
    expect(screen.getAllByText("Family signs").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Sign$/ })).toHaveLength(LESSONS.length));
    expect(screen.getAllByText("Family signs").length).toBeGreaterThan(0);
  });

  it("uses one count in the header, the filter chip and the menu badge", async () => {
    renderAt("/sign-offs");
    await screen.findAllByRole("button", { name: /^Sign$/ });
    const nav = screen.getByRole("navigation", { name: "Main" });
    const link = await within(nav).findByRole("link", { name: /Sign-Offs, \d+ waiting/ });
    const badge = link.getAttribute("aria-label")?.match(/(\d+) waiting/)?.[1];
    expect(screen.getByText(`Waiting on school: ${badge}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: `Waiting on school (${badge})` })).toBeTruthy();
  });

  it("signs a lesson and it leaves the list", async () => {
    renderAt("/sign-offs");
    const buttons = await screen.findAllByRole("button", { name: /^Sign$/ });
    fireEvent.click(buttons[0]);
    const dialog = await screen.findByRole("dialog", { name: "Sign This Lesson" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign drive" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Sign$/ })).toHaveLength(LESSONS.length - 1));
    expect(LESSONS.filter((id) => statusOf(id) === "signed")).toHaveLength(1);
  });

  it("bulk signs the selected lessons with a summary", async () => {
    renderAt("/sign-offs");
    await screen.findAllByRole("button", { name: /^Sign$/ });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    fireEvent.click(await screen.findByRole("button", { name: `Sign selected (${LESSONS.length})` }));
    await waitFor(() => expect(screen.getByText(`Signed ${LESSONS.length} of ${LESSONS.length} lessons.`)).toBeTruthy());
    expect(LESSONS.every((id) => statusOf(id) === "signed")).toBe(true);
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Sign$/ })).toBeNull());
  });

  it("reject needs a reason of 3 characters and removes the drive", async () => {
    renderAt("/sign-offs");
    const menu = await openMenu(/^Actions for/);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: "Reject This Drive" });
    const submit = within(dialog).getByRole("button", { name: "Reject drive" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "ab" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "Wrong route" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(LESSONS.filter((id) => statusOf(id) === "rejected")).toHaveLength(1);
  });

  it("void needs a reason and removes the drive for desk staff", async () => {
    renderAt("/sign-offs");
    const menu = await openMenu(/^Actions for/);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Void" }));
    const dialog = await screen.findByRole("dialog", { name: "Void This Drive" });
    const submit = within(dialog).getByRole("button", { name: "Void drive" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "Duplicate entry" } });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(LESSONS.filter((id) => statusOf(id) === "voided")).toHaveLength(1);
  });

  it("hides Void from an instructor", async () => {
    (globalThis as Bag).__LL_DEMO_ROLE__ = "instructor";
    renderAt("/sign-offs");
    const menu = await openMenu(/^Actions for/);
    expect(within(menu).getByRole("menuitem", { name: "Reject" })).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: "Void" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Waiting on family" }));
    await screen.findAllByText("Family signs");
    expect(screen.queryByRole("button", { name: "Remind family" })).toBeNull();
  });

  it("reminds the family on a practice drive", async () => {
    renderAt("/sign-offs?filter=family");
    const buttons = await screen.findAllByRole("button", { name: "Remind family" });
    fireEvent.click(buttons[0]);
    await screen.findByText(/Reminder sent to the family of/);
  });

  it("scopes to one drive from a Needs Attention link and clears", async () => {
    renderAt("/sign-offs?drive=d-3");
    await screen.findByText("Showing only the drives you opened.");
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Sign$/ })).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Show the full list" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Sign$/ })).toHaveLength(LESSONS.length));
  });
});
