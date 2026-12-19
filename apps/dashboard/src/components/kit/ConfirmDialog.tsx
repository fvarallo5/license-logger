import { useEffect, useRef } from "react";
import { t } from "../../l10n/t";

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="modal-bg" onClick={onCancel}>
      <div
        ref={ref}
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kit-confirm-title"
        aria-describedby="kit-confirm-body"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="kit-confirm-title">{title}</h2>
        <p id="kit-confirm-body">{body}</p>
        <div className="row end">
          <button type="button" className="btn" onClick={onCancel}>
            {t("kit.confirm.cancel")}
          </button>
          <button type="button" className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm}>
            {confirmLabel ?? t("kit.confirm.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
