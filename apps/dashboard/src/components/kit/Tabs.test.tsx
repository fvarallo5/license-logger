import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expectClean } from "./axe";
import { Tabs } from "./Tabs";

afterEach(cleanup);

function Loc() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.search}</div>;
}

describe("Tabs", () => {
  it("stores the selected tab in ?tab= and passes axe", async () => {
    const { container } = render(
      <MemoryRouter>
        <Loc />
        <Tabs
          tabs={[
            { id: "enrolled", label: "Enrolled", panel: <p>Enrolled list</p> },
            { id: "former", label: "Former", panel: <p>Former list</p> },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Enrolled list")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Former" }));
    expect(screen.getByTestId("loc").textContent).toBe("?tab=former");
    expect(screen.getByText("Former list")).toBeTruthy();
    await expectClean(container);
  });
});
