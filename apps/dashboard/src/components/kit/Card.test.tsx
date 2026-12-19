import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { Card } from "./Card";

afterEach(cleanup);

describe("Card", () => {
  it("shows a title and passes axe", async () => {
    const { container } = render(
      <Card title="Today's Lessons" count="3">
        <p>Avery at 9:00 AM</p>
      </Card>,
    );
    expect(screen.getByRole("heading", { name: "Today's Lessons" })).toBeTruthy();
    await expectClean(container);
  });
});
