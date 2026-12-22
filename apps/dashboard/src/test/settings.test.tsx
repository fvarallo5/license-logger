import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { demo } from "../demo/data";
import { createMockClient } from "../demo/mockClient";
import { expectClean } from "../components/kit/axe";

const client = createMockClient();
vi.mock("../lib/supabase", () => ({ supabase: client, isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
});
afterEach(async () => {
  vi.restoreAllMocks();
  cleanup();
  demo.tables.skill_hides.splice(0, demo.tables.skill_hides.length);
  for (let i = demo.tables.skill_catalog.length - 1; i >= 0; i -= 1) {
    if (demo.tables.skill_catalog[i]?.school_id) demo.tables.skill_catalog.splice(i, 1);
  }
  await new Promise((r) => setTimeout(r, 20));
});

function go(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Settings", () => {
  it("lists the settings sections in the sub-menu", async () => {
    const { container } = go("/school/settings");
    const menu = await screen.findByRole("navigation", { name: "Settings sections" });
    const names = within(menu)
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(names).toEqual(["School Profile", "Booking Rules", "Skills", "Lesson Types", "Integrations", "Notifications", "Danger Zone"]);
    await expectClean(container);
  });

  it("adds a school skill and hides a built-in", async () => {
    const { container } = go("/school/settings?section=skills");
    expect(await screen.findByRole("heading", { name: "Skills" })).toBeTruthy();
    expect(await screen.findByText("Parallel parking")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("New skill"), { target: { value: "Night freeway" } });
    fireEvent.click(screen.getByRole("button", { name: "Add skill" }));
    expect(await screen.findByText("Skill added.")).toBeTruthy();
    expect(screen.getByText("Night freeway")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide Parallel parking" }));
    expect(await screen.findByText("Hidden")).toBeTruthy();
    await expectClean(container);
  });

  it("lists US time zones first with friendly names", async () => {
    go("/school/settings");
    const select = (await screen.findByLabelText("Time zone")) as HTMLSelectElement;
    const texts = Array.from(select.options).map((o) => o.textContent);
    expect(texts[0]).toBe("Eastern time (New York)");
    expect(texts).toContain("Hawaii time (Honolulu)");
    expect(texts.some((x) => x?.includes("America/"))).toBe(false);
  });

  it("saves the school profile", async () => {
    const rpc = vi.spyOn(client, "rpc");
    go("/school/settings");
    await waitFor(() => expect((screen.getByLabelText("School name") as HTMLInputElement).value).toBe("Lone Star Driving Academy"));
    fireEvent.change(screen.getByLabelText("School name"), { target: { value: "Lone Star Driving" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByText("Saved.")).toBeTruthy());
    const call = rpc.mock.calls.findLast((c) => c[0] === "update_school");
    expect(call?.[1]).toMatchObject({ p_name: "Lone Star Driving" });
  });

  it("saves booking rules", async () => {
    const rpc = vi.spyOn(client, "rpc");
    const { container } = go("/school/settings?section=booking");
    const minutes = await screen.findByLabelText("Default lesson (minutes)");
    fireEvent.change(minutes, { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Cancel window (hours)"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Who starts a lesson drive"), { target: { value: "either" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByText("Saved.")).toBeTruthy());
    const call = rpc.mock.calls.findLast((c) => c[0] === "update_school");
    expect(call?.[1]).toMatchObject({ p_default_lesson_minutes: 90, p_cancel_window_hours: 12, p_who_starts: "either" });
    await expectClean(container);
  });

  it("shows lesson types without raw codes", async () => {
    go("/school/settings?section=lessonTypes");
    expect(await screen.findByText("Behind the wheel")).toBeTruthy();
    expect(screen.queryByText("btw")).toBeNull();
  });

  it("changes a notification setting", async () => {
    const rpc = vi.spyOn(client, "rpc");
    const { container } = go("/school/settings?section=notifications");
    const digest = await screen.findByLabelText(/Daily digest/);
    expect((digest as HTMLInputElement).checked).toBe(false);
    fireEvent.click(digest);
    await waitFor(() => {
      const call = rpc.mock.calls.findLast((c) => c[0] === "update_notify_settings");
      expect(call?.[1]).toMatchObject({ p_settings: { daily_digest: true } });
    });
    expect(screen.getByText("Family invites")).toBeTruthy();
    await expectClean(container);
  });

  it("explains the danger zone is empty", async () => {
    const { container } = go("/school/settings?section=danger");
    expect(await screen.findByText(/isn’t available here yet/)).toBeTruthy();
    await expectClean(container);
  });
});
