import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expectClean } from "./axe";
import { SidePanel } from "./SidePanel";

afterEach(cleanup);

function Loc() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.search}</div>;
}

describe("SidePanel", () => {
  it("opens from ?panel= and closes back to the url", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/?panel=student"]}>
        <Loc />
        <SidePanel id="student" title="Avery Brooks">
          <p>Permit on file</p>
        </SidePanel>
      </MemoryRouter>,
    );
    expect(screen.getByRole("dialog", { name: "Avery Brooks" })).toBeTruthy();
    await expectClean(container);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("loc").textContent).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
