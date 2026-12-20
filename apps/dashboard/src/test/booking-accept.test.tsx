import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createMockClient } from "../demo/mockClient";
import { demo } from "../demo/data";

vi.mock("../lib/supabase", () => {
  const client = createMockClient();
  return { supabase: client, isDemo: true, configError: null };
});

const { SessionProvider } = await import("../session");
const { default: App } = await import("../App");

describe("Booking requests", () => {
  beforeEach(() => {
    globalThis.__LL_OFFLINE_MEM__ = new Map();
    const rows = demo.tables.reservations as { id: string; status: string }[];
    if (rows[0]) rows[0].status = "requested";
  });
  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 20));
  });

  function renderRequests() {
    return render(
      <MemoryRouter initialEntries={["/schedule?tab=requests"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>,
    );
  }

  it("accepts a request and removes it from the open queue", async () => {
    renderRequests();
    expect(await screen.findByRole("heading", { name: "Requests" }, { timeout: 8000 })).toBeTruthy();
    const accept = await screen.findAllByRole("button", { name: "Accept" }, { timeout: 8000 });
    expect(accept.length).toBeGreaterThan(0);
    fireEvent.click(accept[0]);
    await waitFor(() => {
      expect(screen.queryAllByRole("button", { name: "Accept" }).length).toBeLessThan(accept.length);
    });
  });

  it("declines a request only after a reason", async () => {
    renderRequests();
    const decline = await screen.findAllByRole("button", { name: "Decline" }, { timeout: 8000 });
    fireEvent.click(decline[0]);
    const dialog = await screen.findByRole("dialog", { name: "Decline Request" });
    const confirm = screen.getByRole("button", { name: "Decline request" });
    expect(confirm).toHaveProperty("disabled", true);
    fireEvent.change(dialog.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Car is in the shop" } });
    expect(confirm).toHaveProperty("disabled", false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    });
  });
});
