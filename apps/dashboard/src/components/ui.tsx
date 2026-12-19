import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { t } from "../l10n/t";
import { useOptionalSession } from "../session";
import { NestTabs } from "../shell/NestTabs";
import { matchPage, nestTabs, pageTitle } from "../shell/pages";

export function Loading({ label = "Loading…" }: { label?: string }) {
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
          Try again
        </button>
      )}
    </div>
  );
}
export function Badge({ tone = "", children }: { tone?: "ok" | "warn" | "bad" | "info" | ""; children: ReactNode }) {
  return <span className={`badge ${tone ? "b-" + tone : ""}`}>{children}</span>;
}
export function PageHeader({
  title,
  desc,
  children,
  lockTitle = false,
}: {
  title: string;
  desc?: string;
  children?: ReactNode;
  /** Keep `title` even when the registry has another heading (No Access, a student's name). */
  lockTitle?: boolean;
}) {
  const session = useOptionalSession();
  const location = useLocation();
  const page = session?.current && !lockTitle ? matchPage(location.pathname, location.search) : undefined;
  const shown = page && !page.keepTitle ? pageTitle(page, session?.current?.role) : title;
  const tabs =
    page && page.nest !== false && session?.current
      ? nestTabs(session.current, page.rail).map((tab) => ({ ...tab, label: t(tab.labelKey) }))
      : [];
  useEffect(() => {
    document.title = `${shown} · LicenseLogger`;
  }, [shown]);
  return (
    <div className="page-head">
      <div className="ph">
        <div className="ph-copy">
          <h1>{shown}</h1>
          {desc && <p>{desc}</p>}
        </div>
        {children ? (
          <>
            <div className="spacer" aria-hidden />
            <div className="ph-actions">{children}</div>
          </>
        ) : null}
      </div>
      <NestTabs label={page ? t(page.railLabelKey) : ""} tabs={tabs} selectedId={page?.id ?? ""} />
    </div>
  );
}
export function Card({ title, count, actions, children }: { title?: string; count?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      {title && (
        <div className="ch">
          <h2>{title}</h2>
          {count != null && <small>{count}</small>}
          <div className="spacer" />
          {actions}
        </div>
      )}
      {children}
    </section>
  );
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
    <nav className="pager" aria-label="Pagination">
      <span>Page {page + 1}</span>
      <button className="btn sm" disabled={!hasPrev || loading} onClick={onPrev}>
        ← Prev
      </button>
      <button className="btn sm" disabled={!hasNext || loading} onClick={onNext}>
        Next →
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
  const p = need > 0 ? Math.min(100, Math.round((have / need) * 100)) : 100;
  return (
    <div title={label}>
      <div
        className={`bar ${p >= 100 ? "done" : ""}`}
        aria-label={label}
        role="progressbar"
        aria-valuenow={p}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}
