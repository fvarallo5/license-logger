import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { InfoTip } from "./InfoTip";

afterEach(cleanup);

describe("InfoTip", () => {
  it("hides the explanation until asked and passes axe", async () => {
    const { container } = render(<InfoTip>Hours count after a sign-off.</InfoTip>);
    expect(screen.queryByText("Hours count after a sign-off.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More info" }));
    expect(screen.getByText("Hours count after a sign-off.")).toBeTruthy();
    await expectClean(container);
  });
});
