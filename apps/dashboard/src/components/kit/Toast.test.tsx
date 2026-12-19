import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { Toast } from "./Toast";

afterEach(cleanup);

describe("Toast", () => {
  it("announces a message and passes axe", async () => {
    const onDismiss = vi.fn();
    const { container } = render(<Toast message="Payment recorded." onDismiss={onDismiss} />);
    expect(screen.getByRole("status").textContent).toContain("Payment recorded.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
    await expectClean(container);
  });
});
