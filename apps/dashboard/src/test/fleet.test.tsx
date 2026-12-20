import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

describe("Fleet", () => {
  it("lists cars and lots map section", async () => {
    render(
      <MemoryRouter initialEntries={["/school/fleet?tab=lots"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Cars & Lots" })).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/Main lot|Search address|OpenStreetMap|not pinned/i).length).toBeGreaterThan(0));
  });
});
