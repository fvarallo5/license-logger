import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expectClean } from "./axe";
import { PageHeader } from "./PageHeader";

afterEach(cleanup);

describe("PageHeader", () => {
  it("sets the tab title and passes axe", async () => {
    const { container } = render(
      <MemoryRouter>
        <PageHeader title="Students" />
      </MemoryRouter>,
    );
    expect(document.title).toBe("Students · LicenseLogger");
    expect(screen.getByRole("heading", { name: "Students" })).toBeTruthy();
    await expectClean(container);
  });
});
