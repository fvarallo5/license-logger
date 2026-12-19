import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { t } from "../../l10n/t";

/** A panel that is open when `?panel=` equals `id`. Closing removes the param. */
export function SidePanel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const open = params.get("panel") === id;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete("panel");
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;
  return (
    <div className="kit-panel-bg" onClick={close}>
      <div className="kit-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <header className="kit-panel-head">
          <h2 id={titleId}>{title}</h2>
          <button ref={closeRef} type="button" className="btn sm" onClick={close}>
            {t("kit.panel.close")}
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
