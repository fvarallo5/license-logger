import { useNavigate } from "react-router-dom";
import { t, type StringKey } from "../l10n/t";

export type NestTabModel = {
  pageId: string;
  labelKey: StringKey;
  href: string;
  badge?: number;
};

export function NestTabs({ label, tabs, selectedId }: { label: string; tabs: NestTabModel[]; selectedId: string }) {
  const navigate = useNavigate();
  if (tabs.length < 2) return null;

  function move(fromId: string, key: string) {
    const index = Math.max(
      0,
      tabs.findIndex((tab) => tab.pageId === fromId),
    );
    let next = index;
    if (key === "ArrowRight") next = (index + 1) % tabs.length;
    if (key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (key === "Home") next = 0;
    if (key === "End") next = tabs.length - 1;
    const tab = tabs[next];
    if (!tab) return;
    navigate(tab.href);
    window.setTimeout(() => document.getElementById(`nest-tab-${tab.pageId}`)?.focus(), 0);
  }

  return (
    <div className="nest-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => {
        const selected = tab.pageId === selectedId;
        const name = t(tab.labelKey);
        const count = tab.badge ?? 0;
        return (
          <button
            key={tab.pageId}
            id={`nest-tab-${tab.pageId}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={count > 0 ? t("shell.badge.count", { label: name, count }) : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => navigate(tab.href)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              move(tab.pageId, event.key);
            }}
          >
            {name}
            {count > 0 ? <span className="nest-badge">{count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
