import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { StatusPill } from "./StatusPill";

afterEach(cleanup);

describe("StatusPill", () => {
  it("shows the label, not the code, and passes axe", async () => {
    const { container } = render(<StatusPill group="driveStatus" code="in_progress" />);
    expect(screen.getByText("Driving now")).toBeTruthy();
    expect(screen.queryByText("in_progress")).toBeNull();
    await expectClean(container);
  });
});
