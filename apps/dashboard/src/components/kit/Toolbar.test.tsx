import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { Toolbar } from "./Toolbar";

afterEach(cleanup);

describe("Toolbar", () => {
  it("groups page tools and passes axe", async () => {
    const { container } = render(
      <Toolbar>
        <button type="button">Add student</button>
      </Toolbar>,
    );
    expect(screen.getByRole("group", { name: "Page tools" })).toBeTruthy();
    await expectClean(container);
  });
});
