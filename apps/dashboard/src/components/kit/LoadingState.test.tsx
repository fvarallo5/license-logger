import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { LoadingState } from "./LoadingState";

afterEach(cleanup);

describe("LoadingState", () => {
  it("shows skeleton rows and passes axe", async () => {
    const { container } = render(<LoadingState rows={3} />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    expect(container.querySelectorAll(".kit-skel")).toHaveLength(3);
    await expectClean(container);
  });
});
