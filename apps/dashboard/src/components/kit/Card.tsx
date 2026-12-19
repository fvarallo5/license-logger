import type { ReactNode } from "react";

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
