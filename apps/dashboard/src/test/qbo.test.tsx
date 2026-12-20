import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";
import { expectClean } from "../components/kit/axe";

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

describe("Integrations", () => {
  it("says QuickBooks isn’t available yet when the deployment has it off", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/quickbooks"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Integrations" })).toBeTruthy();
    expect(await screen.findByText("QuickBooks isn’t available yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Connect to QuickBooks/i })).toBeNull();
    expect(container.textContent).not.toMatch(/\.env|VITE_|\.ts\b/);
    await expectClean(container);
  });
});
