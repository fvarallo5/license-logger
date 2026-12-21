import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Ellipsis } from "lucide-react";
import { t } from "../l10n/t";
import { roleLabel } from "../lib/format";
import type { ThemeMode } from "../lib/theme";
import type { Membership } from "../lib/types";
import { RailIcon } from "./icons";
import { dockEntries, matchPage, type RailEntry } from "./pages";

export const THEMES: { id: ThemeMode; label: "shell.theme.auto" | "shell.theme.light" | "shell.theme.dark" }[] = [
  { id: "system", label: "shell.theme.auto" },
  { id: "light", label: "shell.theme.light" },
  { id: "dark", label: "shell.theme.dark" },
];

type Props = {
  current: Membership;
  memberships: Membership[];
  /** Every rail entry the member may open. The dock shows four; the rest go in the More sheet. */
  entries: RailEntry[];
  display: string;
  email: string | undefined;
  signOffs: number;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  selectSchool: (id: string) => void;
  familyView: boolean;
  onSignOut: () => void;
};

/** Phone dock (UX plan §2): four pages plus a More sheet. Hidden from 768 px up by CSS. */
export function PhoneDock({
  current,
  memberships,
  entries,
  display,
  email,
  signOffs,
  theme,
  setTheme,
  selectSchool,
  familyView,
  onSignOut,
}: Props) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const found = matchPage(location.pathname, location.search);
  // The Needs Attention list belongs to Today.
  const here = found ? { rail: found.rail === "attention" ? "today" : found.rail } : undefined;
  const docked = dockEntries(current);
  const dockedIds = new Set(docked.map((entry) => entry.id));
  const rest = entries.filter((entry) => !dockedIds.has(entry.id));
  // Highlight More when the open page lives in the sheet.
  const inMore = Boolean(here) && !dockedIds.has(here?.rail ?? "");

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!moreOpen) return;
    sheetRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMoreOpen(false);
      moreRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  function name(label: string, badge: "signoffs" | null) {
    return badge === "signoffs" && signOffs > 0 ? t("shell.badge.name", { label, count: signOffs }) : label;
  }

  return (
    <>
      <nav className="phone-dock" aria-label={t("shell.dock.label")}>
        {docked.map((entry) => {
          const active = here?.rail === entry.id;
          return (
            <Link
              key={entry.id}
              to={entry.to}
              className={active ? "active" : undefined}
              aria-current={active ? "page" : undefined}
              aria-label={name(entry.label, entry.badge)}
            >
              <span className="dock-ico">
                <RailIcon name={entry.icon} />
                {entry.badge === "signoffs" && signOffs > 0 ? <i className="rail-dot" aria-hidden /> : null}
              </span>
              <span className="dock-label">{entry.label}</span>
            </Link>
          );
        })}
        <button
          ref={moreRef}
          type="button"
          className={inMore ? "active" : undefined}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls="phone-more"
          onClick={() => setMoreOpen((value) => !value)}
        >
          <span className="dock-ico">
            <Ellipsis size={20} strokeWidth={1.8} aria-hidden />
          </span>
          <span className="dock-label">{t("shell.dock.more")}</span>
        </button>
      </nav>
      {moreOpen ? (
        <>
          <button type="button" className="phone-sheet-bg" aria-label={t("shell.dock.moreClose")} onClick={() => setMoreOpen(false)} />
          <div
            className="phone-sheet"
            id="phone-more"
            role="dialog"
            aria-modal="true"
            aria-label={t("shell.dock.moreTitle")}
            tabIndex={-1}
            ref={sheetRef}
          >
            <div className="phone-sheet-who">
              <p className="account-name">{display}</p>
              <p className="account-role">{roleLabel[current.role]}</p>
              {email && display !== email ? <p className="account-email">{email}</p> : null}
            </div>
            {rest.length ? (
              <div className="phone-sheet-links">
                {rest.map((entry) => (
                  <Link
                    key={entry.id}
                    to={entry.to}
                    className="phone-sheet-link"
                    aria-current={here?.rail === entry.id ? "page" : undefined}
                  >
                    <RailIcon name={entry.icon} />
                    <span>{t(entry.labelKey)}</span>
                  </Link>
                ))}
              </div>
            ) : null}
            {memberships.length > 1 ? (
              <select
                aria-label={t("shell.account.school")}
                value={current.school_id}
                onChange={(event) => selectSchool(event.target.value)}
              >
                {memberships.map((member) => (
                  <option key={member.school_id} value={member.school_id}>
                    {member.schools?.name ?? member.school_id}
                  </option>
                ))}
              </select>
            ) : null}
            {familyView ? (
              <Link className="btn" to="/family">
                {t("shell.account.familyView")}
              </Link>
            ) : null}
            <div className="account-theme" role="group" aria-label={t("shell.account.theme")}>
              {THEMES.map((mode) => (
                <button key={mode.id} type="button" aria-pressed={theme === mode.id} onClick={() => setTheme(mode.id)}>
                  {t(mode.label)}
                </button>
              ))}
            </div>
            <button type="button" className="btn" onClick={onSignOut}>
              {t("shell.account.signOut")}
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}
