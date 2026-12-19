import { useEffect, useRef, type ReactNode } from "react";
import { t } from "../l10n/t";
import { ProgressBar } from "./kit/ProgressBar";

export { PageHeader } from "./kit/PageHeader";
export { Card } from "./kit/Card";

export function Loading({ label = t("shell.loading") }: { label?: string }) {
  return (
    <div className="state" role="status">
      {label}
    </div>
  );
}
export function Empty({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div className="state empty-state">
      {title && <div className="empty-title">{title}</div>}
      <div className="empty-body">{children}</div>
    </div>
  );
}
export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="alert bad" role="alert">
      {error}{" "}
      {onRetry && (
        <button className="btn sm" onClick={onRetry}>
          {t("kit.button.tryAgain")}
        </button>
      )}
    </div>
  );
}
export function Badge({ tone = "", children }: { tone?: "ok" | "warn" | "bad" | "info" | ""; children: ReactNode }) {
  return <span className={`badge ${tone ? "b-" + tone : ""}`}>{children}</span>;
}
export function Pager({
  page,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  loading,
}: {
  page: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  loading?: boolean;
}) {
  if (!hasPrev && !hasNext) return null;
  return (
    <nav className="pager" aria-label={t("kit.label.pagination")}>
      <span>{t("kit.label.page", { page: page + 1 })}</span>
      <button className="btn sm" disabled={!hasPrev || loading} onClick={onPrev}>
        ← {t("kit.button.previous")}
      </button>
      <button className="btn sm" disabled={!hasNext || loading} onClick={onNext}>
        {t("kit.button.next")} →
      </button>
    </nav>
  );
}
/** Accessible dialog: closes on Escape or backdrop click and focuses its first field. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
export function Progress({ have, need, label }: { have: number; need: number; label?: string }) {
  return <ProgressBar have={have} need={need} label={label} />;
}
