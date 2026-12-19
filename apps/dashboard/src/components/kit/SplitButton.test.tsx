import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { SplitButton } from "./SplitButton";

afterEach(cleanup);

describe("SplitButton", () => {
  it("runs the main action and a menu item, and passes axe", async () => {
    const onClick = vi.fn();
    const onCsv = vi.fn();
    const { container } = render(
      <SplitButton label="Export PDF" onClick={onClick} items={[{ id: "csv", label: "Export CSV", onSelect: onCsv }]} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(onClick).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export CSV" }));
    expect(onCsv).toHaveBeenCalledOnce();
    await expectClean(container);
  });
});
