import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { FilterChips } from "./FilterChips";

afterEach(cleanup);

describe("FilterChips", () => {
  it("toggles a chip and passes axe", async () => {
    const onToggle = vi.fn();
    const { container } = render(
      <FilterChips
        chips={[
          { id: "active", label: "Active", selected: true },
          { id: "graduated", label: "Graduated", selected: false },
        ]}
        onToggle={onToggle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Graduated" }));
    expect(onToggle).toHaveBeenCalledWith("graduated");
    expect(screen.getByRole("button", { name: "Active" }).getAttribute("aria-pressed")).toBe("true");
    await expectClean(container);
  });
});
