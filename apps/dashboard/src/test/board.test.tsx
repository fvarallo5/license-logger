import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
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

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Schedule replaces Board", () => {
  it("Home is the default landing; /board opens Schedule", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
    cleanup();
    renderAt("/board");
    expect(await screen.findByRole("heading", { name: "Schedule" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Today" })).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "Day" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Week" })).toBeTruthy();
    expect(screen.getByLabelText("Filter by instructor")).toBeTruthy();
  });

  it("nav highlights Schedule", async () => {
    renderAt("/schedule");
    await screen.findByRole("heading", { name: "Schedule" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Schedule" }).getAttribute("aria-current")).toBe("page");
  });
});
