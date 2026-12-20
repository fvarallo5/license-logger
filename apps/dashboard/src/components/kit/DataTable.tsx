import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { t } from "../../l10n/t";
import { useCardLayout } from "./useCardLayout";

export type DataColumn<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
};

export type RowAction = { id: string; label: string; onSelect: () => void };

function compare(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

export function DataTable<T>({
  rows,
  columns,
  rowId,
  rowName,
  cardRender,
  caption,
  hideCaption = false,
  selectable = false,
  selectedIds,
  onSelectedChange,
  canSelect,
  rowMenu,
}: {
  rows: readonly T[];
  columns: readonly DataColumn<T>[];
  rowId: (row: T) => string;
  rowName: (row: T) => string;
  cardRender: (row: T) => ReactNode;
  caption: string;
  /** Keep the caption for screen readers when a card title already says the same thing. */
  hideCaption?: boolean;
  selectable?: boolean;
  /** Controlled selection. Leave out and the table keeps its own. */
  selectedIds?: ReadonlySet<string>;
  onSelectedChange?: (ids: ReadonlySet<string>) => void;
  /** Rows that fail this get no checkbox. */
  canSelect?: (row: T) => boolean;
  rowMenu?: (row: T) => readonly RowAction[];
}) {
  const cards = useCardLayout();
  const [sort, setSort] = useState<{ id: string; dir: "asc" | "desc" } | null>(null);
  const [ownSelected, setOwnSelected] = useState<ReadonlySet<string>>(() => new Set());
  const selected = selectedIds ?? ownSelected;
  const setSelected = (next: ReadonlySet<string>) => {
    if (onSelectedChange) onSelectedChange(next);
    if (!selectedIds) setOwnSelected(next);
  };
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuId = useId();

  const sorted = [...rows];
  if (sort) {
    const column = columns.find((col) => col.id === sort.id);
    if (column?.sortValue) {
      const dir = sort.dir === "asc" ? 1 : -1;
      const value = column.sortValue;
      sorted.sort((a, b) => compare(value(a), value(b)) * dir);
    }
  }

  function toggleSort(id: string) {
    setSort((prev) => {
      if (!prev || prev.id !== id) return { id, dir: "asc" };
      if (prev.dir === "asc") return { id, dir: "desc" };
      return null;
    });
  }

  function toggleRow(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  const pickable = (row: T) => selectable && (canSelect ? canSelect(row) : true);
  const ids = sorted.filter(pickable).map(rowId);
  const allOn = ids.length > 0 && ids.every((id) => selected.has(id));

  function toggleAll() {
    setSelected(allOn ? new Set() : new Set(ids));
  }

  if (cards) {
    return (
      <ul className="kit-dt-cards" aria-label={caption}>
        {sorted.length === 0 ? <li className="muted">{t("kit.table.empty")}</li> : null}
        {sorted.map((row) => {
          const id = rowId(row);
          const name = rowName(row);
          return (
            <li key={id} className="kit-dt-card">
              {pickable(row) ? (
                <label className="kit-check">
                  <input
                    type="checkbox"
                    checked={selected.has(id)}
                    onChange={() => toggleRow(id)}
                    aria-label={t("kit.table.selectRow", { name })}
                  />
                </label>
              ) : null}
              <div className="kit-dt-card-body">{cardRender(row)}</div>
              {rowMenu ? (
                <RowMenu
                  name={name}
                  actions={rowMenu(row)}
                  open={menuFor === id}
                  menuId={menuId}
                  onToggle={() => setMenuFor(menuFor === id ? null : id)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="kit-dt-scroll">
      <table className="t kit-dt-table">
        <caption className={hideCaption ? "kit-caption kit-sr" : "kit-caption"}>{caption}</caption>
        <thead>
          <tr>
            {selectable ? (
              <th>
                <input type="checkbox" checked={allOn} onChange={toggleAll} aria-label={t("kit.table.selectAll")} />
              </th>
            ) : null}
            {columns.map((column) => {
              const active = sort?.id === column.id ? sort.dir : null;
              return (
                <th key={column.id} aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"}>
                  {column.sortValue ? (
                    <button type="button" className="kit-sort" onClick={() => toggleSort(column.id)}>
                      {column.header}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
            {rowMenu ? (
              <th>
                <span className="kit-sr">{t("kit.table.actionsColumn")}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const id = rowId(row);
            const name = rowName(row);
            return (
              <tr key={id}>
                {selectable ? (
                  <td>
                    {pickable(row) ? (
                      <input
                        type="checkbox"
                        checked={selected.has(id)}
                        onChange={() => toggleRow(id)}
                        aria-label={t("kit.table.selectRow", { name })}
                      />
                    ) : null}
                  </td>
                ) : null}
                {columns.map((column) => (
                  <td key={column.id}>{column.cell(row)}</td>
                ))}
                {rowMenu ? (
                  <td>
                    <RowMenu
                      name={name}
                      actions={rowMenu(row)}
                      open={menuFor === id}
                      menuId={menuId}
                      onToggle={() => setMenuFor(menuFor === id ? null : id)}
                    />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RowMenu({
  name,
  actions,
  open,
  menuId,
  onToggle,
}: {
  name: string;
  actions: readonly RowAction[];
  open: boolean;
  menuId: string;
  onToggle: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) onToggle();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onToggle();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onToggle]);
  return (
    <div className="kit-row-menu" ref={root}>
      <button
        type="button"
        className="btn sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={onToggle}
      >
        {t("kit.table.actions", { name })}
      </button>
      {open ? (
        <div id={menuId} role="menu" className="kit-menu">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onToggle();
                action.onSelect();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
