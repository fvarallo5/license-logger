import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { Avatar, laneForName } from "./Avatar";

afterEach(cleanup);

describe("Avatar", () => {
  it("shows initials in an instructor lane and passes axe", async () => {
    const { container } = render(<Avatar name="Dana Whitfield" />);
    const avatar = screen.getByRole("img", { name: "Dana Whitfield" });
    expect(avatar.textContent).toBe("DW");
    expect(laneForName("Dana Whitfield")).toBeGreaterThanOrEqual(1);
    expect(laneForName("Dana Whitfield")).toBeLessThanOrEqual(8);
    await expectClean(container);
  });
});
