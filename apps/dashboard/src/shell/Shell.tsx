import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, Search } from "lucide-react";
import { AttentionBell } from "../components/AttentionBell";
import { PwaChrome } from "../components/PwaChrome";
import { SearchPalette } from "../components/SearchPalette";
import { StudentPanel } from "../components/StudentPanel";
import { t } from "../l10n/t";
import { hasFamilyView } from "../lib/account";
import { roleLabel } from "../lib/format";
import { supabase, isDemo } from "../lib/supabase";
import { applyTheme, readTheme, type ThemeMode } from "../lib/theme";
import type { Membership } from "../lib/types";
import { AttentionProvider, useAttention } from "../lib/useAttention";
import { useOptionalSession } from "../session";
import { RailIcon } from "./icons";
import { matchPage, railEntries } from "./pages";

export type DeskProps = {
  current: Membership;
  memberships: Membership[];
  email: string | undefined;
  name: string;
  selectSchool: (id: string) => void;
  children: ReactNode;
};

const THEMES: { id: ThemeMode; label: "shell.theme.auto" | "shell.theme.light" | "shell.theme.dark" }[] = [
  { id: "system", label: "shell.theme.auto" },
  { id: "light", label: "shell.theme.light" },
  { id: "dark", label: "shell.theme.dark" },
];

function initials(name: string): string {
  const cleaned = name.includes("@") ? (name.split("@")[0] ?? "").replace(/[._-]+/g, " ") : name;
  const parts = cleaned.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

function useNarrowScreen(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 767px)");
    if (!mq) return;
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return narrow;
}

export function DeskShell(props: DeskProps) {
  return (
    <AttentionProvider schoolId={props.current.school_id}>
      <DeskFrame {...props} />
    </AttentionProvider>
  );
}

function DeskFrame({ current, memberships, email, name, selectSchool, children }: DeskProps) {
  const location = useLocation();
  const attention = useAttention();
  const [theme, setTheme] = useState<ThemeMode>(() => readTheme());
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const userId = useOptionalSession()?.session?.user.id ?? current.user_id;
  const accountRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrowScreen();
  const here = matchPage(location.pathname, location.search);
  const entries = railEntries(current);
  const railHidden = narrow && !open;
  const display = name || email || "";
  const familyView = hasFamilyView(useOptionalSession()?.account ?? null);

  useEffect(() => {
    applyTheme(theme);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq?.addEventListener) return;
    const onChange = () => theme === "system" && applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    setOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      setSearchOpen((value) => !value);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!accountOpen && !open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAccountOpen(false);
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [accountOpen, open]);

  useEffect(() => {
    if (!accountOpen) return;
    const onDoc = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [accountOpen]);

  function schoolControl(label: string, className?: string) {
    if (memberships.length < 2) return null;
    return (
      <select className={className} aria-label={label} value={current.school_id} onChange={(event) => selectSchool(event.target.value)}>
        {memberships.map((member) => (
          <option key={member.school_id} value={member.school_id}>
            {member.schools?.name ?? member.school_id}
          </option>
        ))}
      </select>
    );
  }

  function itemName(label: string, badge: "signoffs" | null) {
    const count = badge === "signoffs" ? attention.signOffs : 0;
    return count > 0 ? t("shell.badge.name", { label, count }) : label;
  }

  const main = entries.filter((entry) => !entry.foot);
  const foot = entries.filter((entry) => entry.foot);

  function railLink(entry: (typeof entries)[number]) {
    const label = t(entry.labelKey);
    const active = here?.rail === entry.id;
    return (
      <Link
        key={entry.id}
        to={entry.to}
        className={active ? "rail-item active" : "rail-item"}
        aria-current={active ? "page" : undefined}
        aria-label={itemName(label, entry.badge)}
        title={itemName(label, entry.badge)}
        onClick={() => setOpen(false)}
      >
        <span className="rail-ico">
          <RailIcon name={entry.icon} />
          {entry.badge === "signoffs" && attention.signOffs > 0 ? <i className="rail-dot" aria-hidden /> : null}
        </span>
        <span className="rail-label">{label}</span>
      </Link>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">
        {t("shell.skip")}
      </a>
      <PwaChrome />
      <div className={open ? "desk rail-open" : "desk"}>
        <aside
          className="rail"
          aria-label={t("shell.school.label")}
          aria-hidden={railHidden || undefined}
          inert={railHidden ? true : undefined}
        >
          <Link className="rail-brand" to="/" aria-label={t("shell.brand.home")}>
            <img src="/brand/icon.svg" alt="" width={40} height={40} />
          </Link>
          <nav className="rail-nav" aria-label={t("shell.nav.main")}>
            {main.map(railLink)}
          </nav>
          <div className="rail-foot">
            {foot.map(railLink)}
            <div className="account" ref={accountRef}>
              <button
                type="button"
                className="rail-avatar-btn"
                aria-label={t("shell.account.menu")}
                aria-haspopup="true"
                aria-expanded={accountOpen}
                aria-controls="account-menu"
                onClick={() => setAccountOpen((value) => !value)}
              >
                <span className="rail-avatar" aria-hidden>
                  {initials(display)}
                </span>
              </button>
              {accountOpen ? (
                <div className="account-menu" id="account-menu" role="group" aria-label={t("shell.account.menu")}>
                  <p className="account-name">{display}</p>
                  <p className="account-role">{roleLabel[current.role]}</p>
                  {email && display !== email ? <p className="account-email">{email}</p> : null}
                  {schoolControl(t("shell.account.school"))}
                  {familyView ? (
                    <Link className="btn sm" to="/family">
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
                  <button type="button" className="btn sm" onClick={() => void supabase.auth.signOut()}>
                    {t("shell.account.signOut")}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </aside>
        <div className="desk-main">
          <header className="topbar" role="banner">
            <button
              type="button"
              className="btn icon ghost menu-btn"
              aria-label={open ? t("shell.menu.close") : t("shell.menu.open")}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              <Menu size={20} strokeWidth={1.8} aria-hidden />
            </button>
            {memberships.length > 1 ? (
              schoolControl(t("shell.school.label"), "topbar-school")
            ) : (
              <span className="topbar-school">{current.schools?.name ?? t("shell.brand.home")}</span>
            )}
            <div className="topbar-search-wrap">
              <Search size={16} strokeWidth={1.8} aria-hidden />
              <button
                type="button"
                className="topbar-search"
                aria-label={t("shell.search.label")}
                aria-haspopup="dialog"
                aria-keyshortcuts="Control+K Meta+K"
                title={t("search.label.shortcut")}
                onClick={() => setSearchOpen(true)}
              >
                {t("shell.search.placeholder")}
              </button>
            </div>
            <AttentionBell />
          </header>
          <main id="main" className="page">
            {isDemo ? <div className="demo-banner">{t("shell.demo")}</div> : null}
            {children}
          </main>
        </div>
      </div>
      {searchOpen ? <SearchPalette member={current} userId={userId} onClose={() => setSearchOpen(false)} /> : null}
      <StudentPanel member={current} />
      {open ? <button type="button" className="rail-backdrop" aria-label={t("shell.menu.close")} onClick={() => setOpen(false)} /> : null}
    </>
  );
}
