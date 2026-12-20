import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";

vi.mock("../lib/supabase", () => ({ supabase: createMockClient(), isDemo: true, configError: null }));

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

beforeEach(() => {
  globalThis.__LL_OFFLINE_MEM__ = new Map();
});
afterEach(async () => {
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

describe("Availability replaces Plan", () => {
  it("lists slot templates from /plan", async () => {
    renderAt("/plan");
    expect(await screen.findByRole("heading", { name: "Availability" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Marcus weekdays")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("opens new template modal", async () => {
    renderAt("/schedule?tab=availability");
    await screen.findByRole("heading", { name: "Availability" });
    fireEvent.click(screen.getByRole("button", { name: "Add template" }));
    expect(await screen.findByRole("dialog", { name: "New Slot Template" })).toBeTruthy();
  });

  it("does not offer edit or pause until an update RPC exists", async () => {
    renderAt("/schedule?tab=availability");
    await screen.findByText("Marcus weekdays");
    expect(screen.getByRole("button", { name: "Add template" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });
});
