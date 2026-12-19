import type { ReactNode } from "react";

export function NoticeBanner({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "bad" }) {
  return (
    <div className={`kit-notice kit-notice-${tone}`} role="status">
      {children}
    </div>
  );
}
