import { useEffect, useId, useRef, useState } from "react";
import { t } from "../../l10n/t";

export type SplitItem = { id: string; label: string; onSelect: () => void };

export function SplitButton({ label, onClick, items }: { label: string; onClick: () => void; items: readonly SplitItem[] }) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="kit-split" ref={root}>
      <button type="button" className="btn primary" onClick={onClick}>
        {label}
      </button>
      <button
        type="button"
        className="btn primary kit-split-more"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {t("kit.split.more")}
      </button>
      {open ? (
        <div id={menuId} role="menu" className="kit-menu">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
