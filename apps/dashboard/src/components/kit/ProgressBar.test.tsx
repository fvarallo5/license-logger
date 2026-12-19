import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { ProgressBar } from "./ProgressBar";

afterEach(cleanup);

describe("ProgressBar", () => {
  it("says how much is still needed and passes axe", async () => {
    const { container } = render(<ProgressBar have={12} need={30} unit="h" label="Practice" />);
    expect(screen.getByText("18 h still needed")).toBeTruthy();
    await expectClean(container);
  });

  it("says the goal is met", () => {
    render(<ProgressBar have={30} need={30} />);
    expect(screen.getByText("Goal met")).toBeTruthy();
  });
});
