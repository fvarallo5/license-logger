import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { ConfirmDialog } from "./ConfirmDialog";

afterEach(cleanup);

describe("ConfirmDialog", () => {
  it("confirms, cancels on Escape, and passes axe", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { container } = render(
      <ConfirmDialog
        title="Release student"
        body="They keep their hours."
        confirmLabel="Release"
        danger
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    await expectClean(container);
    fireEvent.click(screen.getByRole("button", { name: "Release" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
