import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import axe from "axe-core";
import { createMockClient } from "../demo/mockClient";
import { clearRecent, hitItems, matchPages, openablePages, readRecent, recentKey, writeRecent } from "../lib/deskSearchModel";
import type { Membership, Role } from "../lib/types";
import "../styles/tokens.css";
import "../styles.css";
import "../styles/rail.css";
import "../styles/kit.css";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

type Bag = typeof globalThis & { __LL_DEMO_ROLE__?: string; __LL_DEMO_PAY__?: boolean };

function setRole(role?: Role, pay = false) {
  const bag = globalThis as Bag;
  if (!role) {
    delete bag.__LL_DEMO_ROLE__;
    delete bag.__LL_DEMO_PAY__;
    return;
  }
  bag.__LL_DEMO_ROLE__ = role;
  bag.__LL_DEMO_PAY__ = pay;
}

afterEach(async () => {
  setRole();
  localStorage.clear();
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

function member(role: Role, access: Record<string, boolean> = {}): Membership {
  return {
    school_id: "s1",
    user_id: "u",
    role,
    access,
    schools: { id: "s1", name: "North", timezone: "America/Chicago" } as Membership["schools"],
  } as Membership;
}

async function openPalette() {
  await screen.findByRole("button", { name: "Search students, staff, cars…" }, { timeout: 5000 });
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  return screen.findByRole("dialog", { name: "Search" }, { timeout: 5000 });
}

function titles(dialog: HTMLElement): string[] {
  return within(dialog)
    .queryAllByRole("option")
    .map((option) => option.querySelector(".search-title")?.textContent ?? "");
}

describe("search model", () => {
  it("only offers pages the role can open", () => {
    const names = (m: Membership) => openablePages(m).map((item) => item.title);
    expect(names(member("front_desk"))).not.toContain("Invoices");
    expect(names(member("front_desk", { pay: true }))).toContain("Invoices");
    expect(names(member("owner"))).toContain("Settings");
    expect(names(member("instructor"))).not.toContain("Settings");
    expect(names(member("instructor"))).not.toContain("Staff");
    expect(names(member("instructor"))).toContain("My Pay");
    expect(matchPages(member("front_desk"), "invoice")).toEqual([]);
    expect(matchPages(member("owner"), "invoice").map((item) => item.href)).toEqual(["/money/invoices"]);
  });

  it("drops staff and car hits for roles that cannot open those pages", () => {
    const hits = [
      { kind: "student" as const, id: "s-1", title: "Avery Brooks", subtitle: "LL-1" },
      { kind: "staff" as const, id: "u-2", title: "Marcus Reed", subtitle: "instructor" },
      { kind: "car" as const, id: "car-1", title: "Blue Civic", subtitle: "TX-LL1" },
    ];
    expect(hitItems(hits, member("instructor")).map((item) => item.kind)).toEqual(["student"]);
    const desk = hitItems(hits, member("front_desk"));
    expect(desk.map((item) => item.kind)).toEqual(["student", "staff", "car"]);
    expect(desk[1]?.subtitle).toBe("Instructor");
  });

  it("keeps recents per user and school and re-checks them against the role", () => {
    const owner = member("owner");
    const invoices = matchPages(owner, "invoices")[0];
    if (!invoices) throw new Error("Invoices page missing");
    writeRecent("u1", "s1", owner, invoices);
    writeRecent("u1", "s1", owner, {
      key: "student:s-1",
      kind: "student",
      title: "Avery Brooks",
      subtitle: "LL-1",
      href: null,
      studentId: "s-1",
    });
    expect(readRecent("u1", "s1", owner).map((item) => item.title)).toEqual(["Avery Brooks", "Invoices"]);
    expect(readRecent("u2", "s1", owner)).toEqual([]);
    expect(readRecent("u1", "s2", owner)).toEqual([]);
    expect(readRecent("u1", "s1", member("front_desk")).map((item) => item.title)).toEqual(["Avery Brooks"]);
    clearRecent("u1", "s1");
    expect(localStorage.getItem(recentKey("u1", "s1"))).toBeNull();
    localStorage.setItem(recentKey("u1", "s1"), "not json");
    expect(readRecent("u1", "s1", owner)).toEqual([]);
  });
});

describe("search palette", () => {
  it("opens with Ctrl K and the top bar box, and closes with Escape", async () => {
    renderAt("/");
    const box = await screen.findByRole("button", { name: "Search students, staff, cars…" });
    box.focus();
    fireEvent.click(box);
    const dialog = await screen.findByRole("dialog", { name: "Search" });
    expect(document.activeElement).toBe(within(dialog).getByRole("combobox"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Search" })).toBeNull());
    expect(document.activeElement).toBe(box);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(await screen.findByRole("dialog", { name: "Search" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Search" })).toBeNull());
  });

  it("works from the keyboard alone: type, arrow, Enter opens a student panel", async () => {
    renderAt("/students");
    const dialog = await openPalette();
    const input = within(dialog).getByRole("combobox");
    fireEvent.change(input, { target: { value: "av" } });
    await waitFor(() => expect(titles(dialog).length).toBeGreaterThan(0));
    await waitFor(() => expect(within(dialog).queryByRole("group", { name: "Students" })).toBeTruthy());
    const options = within(dialog).getAllByRole("option");
    expect(input.getAttribute("aria-activedescendant")).toBe(options[0]?.id);
    const students = within(within(dialog).getByRole("group", { name: "Students" })).getAllByRole("option");
    const target = students[0] as HTMLElement;
    const firstIndex = options.indexOf(target);
    for (let i = 0; i < firstIndex; i += 1) fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(target.getAttribute("aria-selected")).toBe("true");
    const name = target.querySelector(".search-title")?.textContent ?? "";
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toMatch(/panel=student&student=s-\d+/));
    expect(await screen.findByRole("dialog", { name })).toBeTruthy();
    expect(await screen.findByTestId("student-panel")).toBeTruthy();
    expect(
      JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("ll-search-recent")) ?? "") ?? "[]"),
    ).toHaveLength(1);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/students"));
  }, 15000);

  it("navigates to a page with Enter and lists it under Recent next time", async () => {
    renderAt("/");
    let dialog = await openPalette();
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "packages" } });
    await waitFor(() => expect(titles(dialog)).toContain("Packages"));
    fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Enter" });
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/money/packages"));
    dialog = await openPalette();
    expect(within(dialog).getByRole("group", { name: "Recent" })).toBeTruthy();
    expect(titles(dialog)).toEqual(["Packages"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear recent" }));
    expect(within(dialog).queryByRole("group", { name: "Recent" })).toBeNull();
  });

  it("hides money pages from a front desk without pay access", async () => {
    setRole("front_desk", false);
    renderAt("/");
    const dialog = await openPalette();
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "invoices" } });
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toMatch(/No matches/));
    expect(titles(dialog)).toEqual([]);
    cleanup();
    setRole("front_desk", true);
    renderAt("/");
    const withPay = await openPalette();
    fireEvent.change(within(withPay).getByRole("combobox"), { target: { value: "invoices" } });
    await waitFor(() => expect(titles(withPay)).toContain("Invoices"));
  });

  it("hides staff and car rows from an instructor", async () => {
    setRole("instructor");
    renderAt("/");
    const dialog = await openPalette();
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "Blue" } });
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toMatch(/No matches/));
    expect(within(dialog).queryByRole("group", { name: "Cars" })).toBeNull();
  });

  it("finds cars and staff for a desk role and navigates to their pages", async () => {
    renderAt("/");
    const dialog = await openPalette();
    const input = within(dialog).getByRole("combobox");
    fireEvent.change(input, { target: { value: "Blue" } });
    await waitFor(() => expect(within(dialog).getByRole("group", { name: "Cars" })).toBeTruthy());
    fireEvent.click(within(dialog).getByRole("option", { name: /Blue Civic/ }));
    await waitFor(() => expect(screen.getByTestId("loc").textContent).toBe("/school/fleet"));
  });

  it("has no axe violations while open with results", async () => {
    renderAt("/");
    const dialog = await openPalette();
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "al" } });
    await waitFor(() => expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(0));
    const result = await axe.run(document.body, { resultTypes: ["violations"] });
    expect(result.violations.map((v) => `${v.id}: ${v.help}`).join("\n")).toBe("");
  });

  it("keeps Tab inside the dialog", async () => {
    renderAt("/");
    const dialog = await openPalette();
    const input = within(dialog).getByRole("combobox");
    const close = within(dialog).getByRole("button", { name: "Close search" });
    close.focus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(close);
  });
});
