import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expectClean } from "../components/kit/axe";
import { createMockClient } from "../demo/mockClient";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));
const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
  // Demo dates are built around 24 Oct 2026. Fake only the clock so timers still run.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-24T16:00:00Z") });
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await new Promise((r) => setTimeout(r, 20));
});

describe("Staff", () => {
  it("warns about licenses that expire soon, shows role labels, and has no axe violations", async () => {
    renderAt("/school/staff");
    expect(await screen.findByRole("heading", { level: 1, name: "Staff" })).toBeTruthy();
    expect(await screen.findByText("Expires in 17 days")).toBeTruthy();
    expect(screen.queryByText(/front_desk/)).toBeNull();
    expect(screen.getAllByText("Front desk").length).toBeGreaterThan(0);
    expect(screen.getByRole("columnheader", { name: "Rate" })).toBeTruthy();
    await expectClean();
  });

  it("invites with a role label and revokes an invite", async () => {
    renderAt("/school/staff");
    expect(await screen.findByText("new.instructor@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Invite staff" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite Staff" });
    const options = within(dialog)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["Instructor", "Front desk", "Admin"]);
    fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "sam@example.com" } });
    fireEvent.change(within(dialog).getByLabelText("Role"), { target: { value: "front_desk" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send invite" }));
    expect(await screen.findByText("sam@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Revoke sam@example.com" }));
    await waitFor(() => expect(screen.queryByText("sam@example.com")).toBeNull());
  });
});

describe("Cars & Lots", () => {
  it("adds a car and color-codes compliance dates", async () => {
    renderAt("/school/fleet");
    expect(await screen.findByRole("heading", { level: 1, name: "Cars & Lots" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Lots" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Add car" }));
    const add = await screen.findByRole("dialog", { name: "Add Car" });
    fireEvent.change(within(add).getByLabelText("Name"), { target: { value: "Silver Fit" } });
    fireEvent.click(within(add).getByRole("button", { name: "Add" }));
    expect((await screen.findAllByText(/Silver Fit/)).length).toBeGreaterThan(0);

    const menus = await screen.findAllByRole("button", { name: "Actions for Silver Fit" });
    fireEvent.click(menus[0] as HTMLElement);
    fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Edit" }));
    const edit = await screen.findByRole("dialog", { name: /^Edit / });
    fireEvent.change(within(edit).getByLabelText("Service due"), { target: { value: "2026-11-10" } });
    fireEvent.change(within(edit).getByLabelText("Reg due"), { target: { value: "2026-10-01" } });
    fireEvent.click(within(edit).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Nov 10, 2026 · in 17 days")).toBeTruthy();
    expect(screen.getByText(/Oct 1, 2026 · 23 days overdue/)).toBeTruthy();
    await expectClean();
  });

  it("shows the Lots tab with address search and a Pin on map button per lot", async () => {
    renderAt("/school/fleet?tab=lots");
    expect(await screen.findByRole("button", { name: "Add lot" })).toBeTruthy();
    expect(await screen.findByLabelText("Search address")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pin on map: Main lot" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add car" })).toBeNull();
  });
});
