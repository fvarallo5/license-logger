import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expectClean } from "./axe";
import { DataTable } from "./DataTable";
import { CARD_QUERY } from "./useCardLayout";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { id: string; name: string; hours: number };

const rows: Row[] = [
  { id: "a", name: "Avery Brooks", hours: 12 },
  { id: "b", name: "Blair Chen", hours: 4 },
];

const columns = [
  { id: "name", header: "Name", cell: (row: Row) => row.name, sortValue: (row: Row) => row.name },
  { id: "hours", header: "Hours", cell: (row: Row) => String(row.hours), sortValue: (row: Row) => row.hours },
];

function mockWidth(cards: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === CARD_QUERY ? cards : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
  }));
}

function table() {
  return (
    <DataTable
      caption="Students"
      rows={rows}
      columns={columns}
      rowId={(row) => row.id}
      rowName={(row) => row.name}
      selectable
      cardRender={(row) => (
        <article>
          <h3>{row.name}</h3>
          <p>{row.hours} h</p>
        </article>
      )}
      rowMenu={() => [{ id: "open", label: "Open", onSelect: () => {} }]}
    />
  );
}

describe("DataTable", () => {
  it("sorts, selects, and passes axe as a table", async () => {
    mockWidth(false);
    const { container } = render(table());
    expect(screen.getByRole("table", { name: "Students" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));
    const body = screen.getAllByRole("row").map((row) => row.textContent);
    expect(body[1]).toContain("Blair Chen");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByRole("checkbox", { name: "Select Avery Brooks" })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("button", { name: "Actions for Avery Brooks" }));
    expect(screen.getByRole("menuitem", { name: "Open" })).toBeTruthy();
    await expectClean(container);
  });

  it("renders cards under 720 px", async () => {
    mockWidth(true);
    const { container } = render(table());
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("list", { name: "Students" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Avery Brooks" })).toBeTruthy();
    await expectClean(container);
  });
});
