import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expectClean } from "./axe";
import { NoAccess } from "./NoAccess";

afterEach(cleanup);

describe("NoAccess", () => {
  it("tells the person to ask an admin and passes axe", async () => {
    const { container } = render(
      <MemoryRouter>
        <NoAccess />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "No Access" })).toBeTruthy();
    expect(screen.getByText("Ask a school admin if you need this page.")).toBeTruthy();
    await expectClean(container);
  });
});
