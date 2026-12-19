import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { NoticeBanner } from "./NoticeBanner";

afterEach(cleanup);

describe("NoticeBanner", () => {
  it("shows a notice and passes axe", async () => {
    const { container } = render(<NoticeBanner tone="warn">License expires in 12 days.</NoticeBanner>);
    expect(screen.getByRole("status").textContent).toContain("License expires in 12 days.");
    await expectClean(container);
  });
});
