import { useId, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { t } from "../../l10n/t";

export type KitTab = { id: string; label: string; panel: ReactNode };

/** Tabs whose selection lives in `?tab=` (or another query key). The first tab is the default and omits the param. */
export function Tabs({ tabs, param = "tab", label }: { tabs: readonly KitTab[]; param?: string; label?: string }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get(param);
  const current = tabs.some((tab) => tab.id === raw) ? (raw as string) : (tabs[0]?.id ?? "");
  const base = useId();

  function select(id: string) {
    const next = new URLSearchParams(params);
    if (id === tabs[0]?.id) next.delete(param);
    else next.set(param, id);
    setParams(next, { replace: true });
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === current);
    if (index < 0) return;
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) return;
    select(tab.id);
    document.getElementById(`${base}-${tab.id}`)?.focus();
  }

  const shown = tabs.find((tab) => tab.id === current);

  return (
    <div className="kit-tabs">
      <div role="tablist" aria-label={label ?? t("kit.tabs.label")} onKeyDown={onKey}>
        {tabs.map((tab) => {
          const on = tab.id === current;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${base}-${tab.id}`}
              aria-selected={on}
              aria-controls={`${base}-panel-${tab.id}`}
              tabIndex={on ? 0 : -1}
              className={on ? "is-on" : ""}
              onClick={() => select(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {shown && (
        <div role="tabpanel" id={`${base}-panel-${shown.id}`} aria-labelledby={`${base}-${shown.id}`} tabIndex={0}>
          {shown.panel}
        </div>
      )}
    </div>
  );
}
