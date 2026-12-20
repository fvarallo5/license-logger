import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

function go(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe("Packages", () => {
  it("shows each package as a card with its price from cents", async () => {
    const { container } = go("/money/packages");
    expect(await screen.findByRole("heading", { name: "Packages" })).toBeTruthy();
    const list = await screen.findByRole("list", { name: "Packages" });
    await waitFor(() => expect(within(list).getByText("10-hour BTW")).toBeTruthy());
    expect(within(list).getByText("$550.00")).toBeTruthy();
    expect(within(list).getByText("$360.00")).toBeTruthy();
    await expectClean(container);
  });
});

describe("Invoices & Payments", () => {
  it("shows server totals and amounts from cents", async () => {
    const { container } = go("/money/invoices");
    expect(await screen.findByRole("heading", { name: "Invoices & Payments" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("INV-1001")).toBeTruthy());
    expect(screen.getByText("$550.00")).toBeTruthy();
    const totals = screen.getByRole("region", { name: "Money totals" });
    expect(within(totals).getByText("Outstanding")).toBeTruthy();
    await waitFor(() => expect(within(totals).getByText("$200.00")).toBeTruthy());
    await expectClean(container);
  });

  it("previews the new balance, then saves the payment in cents", async () => {
    go("/money/invoices");
    await waitFor(() => expect(screen.getByText("INV-1001")).toBeTruthy());
    fireEvent.click(screen.getAllByRole("button", { name: "Record payment" })[1]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Customer"), { target: { value: "bc-1" } });
    const amount = within(dialog).getByLabelText("Amount in dollars");
    fireEvent.change(amount, { target: { value: "123.45" } });
    expect(within(dialog).getByText("New balance: $76.55")).toBeTruthy();
    fireEvent.change(amount, { target: { value: "250" } });
    expect(within(dialog).getByText("That is more than the $200.00 balance.")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Save payment" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(amount, { target: { value: "123.45" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save payment" }));
    await waitFor(() => expect(screen.getByText("Payment of $123.45 recorded.")).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText("$76.55").length).toBeGreaterThan(0));
  });
});
