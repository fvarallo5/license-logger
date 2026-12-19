import { useId, useState, type ReactNode } from "react";
import { t } from "../../l10n/t";

export function InfoTip({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="kit-tip">
      <button type="button" className="kit-tip-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
        {t("kit.tip.label")}
      </button>
      {open ? (
        <span id={id} role="note" className="kit-tip-body">
          {children}
        </span>
      ) : null}
    </span>
  );
}
