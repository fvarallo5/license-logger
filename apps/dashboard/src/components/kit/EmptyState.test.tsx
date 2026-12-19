import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { EmptyState } from "./EmptyState";

afterEach(cleanup);

describe("EmptyState", () => {
  it("explains the empty page and passes axe", async () => {
    const { container } = render(
      <EmptyState title="No lessons today" action={<button type="button">Plan a lesson</button>}>
        Open Plan to book the first one.
      </EmptyState>,
    );
    expect(screen.getByText("No lessons today")).toBeTruthy();
    await expectClean(container);
  });
});
