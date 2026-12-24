import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";
import { demo } from "../demo/data";
import { expectClean } from "../components/kit/axe";
import { canSignFor, familyStudentIds, hasFamilyView, landingFor } from "../lib/account";
import type { AccountContext } from "../lib/types";
import { requestWindow } from "../family/pages/Lessons";
import "../styles/rail.css";
import "../styles/family.css";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { supabase: client } = await import("../lib/supabase");
const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & {
  __LL_DEMO_ROLE__?: string;
  __LL_DEMO_FAMILY__?: boolean;
  __LL_DEMO_CAN_SIGN__?: boolean;
  __LL_OFFLINE_MEM__?: Map<string, unknown>;
};
const bag = globalThis as Bag;

function Loc() {
  const loc = useLocation();
  return (
    <div data-testid="loc" hidden>
      {loc.pathname}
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

const drives = demo.tables.drives as { id: string; status: string }[];
const startStatus = new Map(drives.map((d) => [d.id, d.status]));

beforeEach(() => {
  bag.__LL_OFFLINE_MEM__ = new Map();
  localStorage.removeItem("ll.familyStudent");
});

afterEach(async () => {
  delete bag.__LL_DEMO_ROLE__;
  delete bag.__LL_DEMO_FAMILY__;
  delete bag.__LL_DEMO_CAN_SIGN__;
  for (const d of drives) d.status = startStatus.get(d.id) ?? d.status;
  cleanup();
  await new Promise((r) => setTimeout(r, 20));
});

const ctx = (over: Partial<AccountContext> = {}): AccountContext => ({
  staff: [],
  family: [],
  student: null,
  account_type: "new",
  ...over,
});
const link = { student_id: "a", first_name: "Riley", last_name: "Adler", school_name: "Green Light", can_sign: true };

describe("account routing rules", () => {
  it("sends staff to the desk, family and students to /family, and everyone else to the choice", () => {
    expect(landingFor(ctx(), true)).toBe("desk");
    expect(landingFor(ctx({ family: [link] }), true)).toBe("desk");
    expect(landingFor(ctx({ family: [link] }), false)).toBe("family");
    expect(landingFor(ctx({ student: "me" }), false)).toBe("family");
    expect(landingFor(ctx(), false)).toBe("choose");
    expect(landingFor(null, false)).toBe("choose");
  });

  it("lists linked students first and only lets can_sign links sign", () => {
    const value = ctx({ family: [link, { ...link, student_id: "b", can_sign: false }], student: "me" });
    expect(familyStudentIds(value)).toEqual(["a", "b", "me"]);
    expect(hasFamilyView(value)).toBe(true);
    expect(canSignFor(value, "a")).toBe(true);
    expect(canSignFor(value, "b")).toBe(false);
    expect(canSignFor(value, "me")).toBe(false);
    expect(hasFamilyView(ctx())).toBe(false);
  });

  it("turns a request into UTC from the school's wall clock", () => {
    const w = requestWindow("2027-01-15", "09:30", 90, "America/Chicago");
    expect(w?.start.toISOString()).toBe("2027-01-15T15:30:00.000Z");
    expect(w?.end.toISOString()).toBe("2027-01-15T17:00:00.000Z");
    expect(requestWindow("", "09:30", 60, "America/Chicago")).toBeNull();
  });
});

// Lazy shell and page chunks plus axe runs: slow CI runners need more than the 1 s and 5 s defaults.
configure({ asyncUtilTimeout: 8000 });

describe("family page", { timeout: 30000 }, () => {
  it("lands a family user on /family with Hours and no school menu", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1, name: "Hours" })).toBeTruthy();
    expect(screen.getByTestId("loc").textContent).toBe("/family");
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(document.querySelector(".family-logo img")?.getAttribute("src")).toBe("/brand/logo-on-light.svg");
    // Linked to two teens: the switcher shows.
    expect(screen.getByRole("combobox", { name: "Showing" })).toBeTruthy();
    await expectClean();
  });

  it("shows NoAccess when a family user opens /students", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    renderAt("/students");
    expect(await screen.findByRole("heading", { level: 1, name: "No Access" })).toBeTruthy();
    expect(screen.getByTestId("loc").textContent).toBe("/students");
  });

  it("redirects /portal to /family", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    renderAt("/portal");
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/family"));
  });

  it("signs a practice drive with the family account after a confirm", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    const spy = vi.spyOn(client, "rpc");
    renderAt("/family/sign");
    expect(await screen.findByRole("heading", { level: 1, name: "Sign Drives" })).toBeTruthy();
    const list = await screen.findByRole("list", { name: "Practice drives waiting for you" });
    const before = within(list).getAllByRole("listitem").length;
    const [firstSign] = within(list).getAllByRole("button", { name: /^Sign practice drive/ });
    if (!firstSign) throw new Error("no Sign button");
    fireEvent.click(firstSign);
    const dialog = await screen.findByRole("alertdialog", { name: "Sign This Practice Drive?" });
    await expectClean();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign drive" }));
    expect(await screen.findByText("Practice drive signed.")).toBeTruthy();
    await waitFor(() => expect(within(list).queryAllByRole("listitem").length).toBe(before - 1));
    const call = spy.mock.calls.find(([name]) => name === "sign_drive");
    expect(call?.[1]).toMatchObject({ p_method: "family_account", p_supervisor_id: null, p_initials: null });
    spy.mockRestore();
  });

  it("needs a reason of 3 or more characters to reject", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    const spy = vi.spyOn(client, "rpc");
    renderAt("/family/sign");
    const list = await screen.findByRole("list", { name: "Practice drives waiting for you" });
    const [firstReject] = within(list).getAllByRole("button", { name: /^Reject practice drive/ });
    if (!firstReject) throw new Error("no Reject button");
    fireEvent.click(firstReject);
    const dialog = await screen.findByRole("dialog", { name: "Reject This Practice Drive" });
    const submit = within(dialog).getByRole("button", { name: "Reject drive" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("What's wrong with it?"), { target: { value: "ab" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("What's wrong with it?"), { target: { value: "Wrong day" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(await screen.findByText(/sent back to/)).toBeTruthy();
    expect(spy.mock.calls.find(([name]) => name === "reject_drive")?.[1]).toMatchObject({ p_reason: "Wrong day" });
    spy.mockRestore();
  });

  it("explains when signing is off for this parent", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    bag.__LL_DEMO_CAN_SIGN__ = false;
    renderAt("/family/sign");
    expect(await screen.findByText("Signing Is Off for You")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Sign practice drive/ })).toBeNull();
  });

  it("sends a lesson request for the teen's instructor", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    const spy = vi.spyOn(client, "rpc");
    renderAt("/family/lessons");
    expect(await screen.findByRole("heading", { level: 1, name: "Lessons" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2099-03-02" } });
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText(/Request sent for/)).toBeTruthy();
    const args = spy.mock.calls.find(([name]) => name === "request_slot")?.[1] as Record<string, unknown>;
    expect(args).toMatchObject({ p_student_id: "s-1", p_instructor_id: "u-2", p_start: "2099-03-02T16:00:00.000Z" });
    await expectClean();
    spy.mockRestore();
  });

  it("renders Billing and Documents without axe violations", async () => {
    bag.__LL_DEMO_ROLE__ = "family";
    renderAt("/family/billing");
    expect(await screen.findByRole("heading", { level: 1, name: "Billing" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("status", { busy: true })).toBeNull());
    await expectClean();
    cleanup();
    renderAt("/family/documents");
    expect(await screen.findByRole("heading", { level: 1, name: "Documents" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download state log (PDF)" })).toBeTruthy();
    await expectClean();
  });

  it("gives staff who are also parents a Switch to family view link", async () => {
    bag.__LL_DEMO_FAMILY__ = true;
    renderAt("/");
    // The account menu resets if the shell remounts when the family links arrive.
    // Click again until the link is in the open menu.
    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
      expect(screen.getByRole("link", { name: "Switch to family view" })).toBeTruthy();
    });
    const link = screen.getByRole("link", { name: "Switch to family view" });
    expect(link.getAttribute("href")).toBe("/family");
    fireEvent.click(link);
    expect(await screen.findByRole("heading", { level: 1, name: "Hours" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    expect(screen.getByRole("link", { name: "Back to the school desk" }).getAttribute("href")).toBe("/");
  });

  it("offers a new account the two choices and redeems an invite code", async () => {
    const { default: Welcome } = await import("../pages/Welcome");
    const spy = vi.spyOn(client, "rpc");
    render(
      <MemoryRouter initialEntries={["/"]}>
        <SessionProvider>
          <Loc />
          <Welcome />
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Set up a driving school" })).toBeTruthy();
    await expectClean();
    fireEvent.click(screen.getByRole("button", { name: "I'm a parent or student" }));
    fireEvent.change(screen.getByLabelText("Invite code"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByText("That code didn't work. Check it and try again.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Invite code"), { target: { value: " ll-family " } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/family"));
    expect(spy.mock.calls.filter(([name]) => name === "redeem_family_invite").at(-1)?.[1]).toEqual({ p_code: "ll-family" });
    spy.mockRestore();
  });

  it("has no family link for staff without a linked teen", async () => {
    renderAt("/");
    fireEvent.click(await screen.findByRole("button", { name: /^Account/ }));
    expect(screen.queryByRole("link", { name: "Switch to family view" })).toBeNull();
  });
});
