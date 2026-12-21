import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useT } from "../../l10n";
import { useOptionalSession } from "../../session";
import { NestTabs } from "../../shell/NestTabs";
import { matchPage, nestTabs, pageTitle } from "../../shell/pages";

export function PageHeader({
  title,
  desc,
  info,
  children,
  lockTitle = false,
  badges,
}: {
  title: string;
  desc?: string;
  /** Help text that used to sit in a paragraph. Rendered as an InfoTip beside the title. */
  info?: ReactNode;
  children?: ReactNode;
  /** Keep `title` even when the registry has another heading (No Access, a student's name). */
  lockTitle?: boolean;
  /** Counts shown on nest tabs, keyed by page id. */
  badges?: Record<string, number>;
}) {
  const translate = useT();
  const session = useOptionalSession();
  const location = useLocation();
  const page = session?.current && !lockTitle ? matchPage(location.pathname, location.search) : undefined;
  const shown = page && !page.keepTitle ? pageTitle(page, session?.current?.role) : title;
  const tabs =
    page && page.nest !== false && session?.current
      ? nestTabs(session.current, page.rail).map((tab) => ({ ...tab, label: translate(tab.labelKey), badge: badges?.[tab.pageId] }))
      : [];
  useEffect(() => {
    document.title = translate("shell.document.title", { page: shown });
  }, [shown, translate]);
  return (
    <div className="page-head">
      <div className="ph">
        <div className="ph-copy">
          <div className="ph-title">
            <h1>{shown}</h1>
            {info}
          </div>
          {desc && <p>{desc}</p>}
          {page?.desktopOnly ? <p className="ph-desktop-note">{translate("shell.desktopOnly")}</p> : null}
        </div>
        {children ? (
          <>
            <div className="spacer" aria-hidden />
            <div className="ph-actions">{children}</div>
          </>
        ) : null}
      </div>
      <NestTabs label={page ? translate(page.railLabelKey) : ""} tabs={tabs} selectedId={page?.id ?? ""} />
    </div>
  );
}
