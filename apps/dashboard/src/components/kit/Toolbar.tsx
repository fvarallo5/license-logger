import type { ReactNode } from "react";
import { t } from "../../l10n/t";

export function Toolbar({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="kit-toolbar" role="group" aria-label={label ?? t("kit.toolbar.label")}>
      {children}
    </div>
  );
}
