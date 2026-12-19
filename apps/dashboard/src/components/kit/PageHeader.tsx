import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { t } from "../../l10n/t";
import { useOptionalSession } from "../../session";
import { NestTabs } from "../../shell/NestTabs";
import { matchPage, nestTabs, pageTitle } from "../../shell/pages";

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
