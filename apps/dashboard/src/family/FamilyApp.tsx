import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { CalendarDays, Clock, Ellipsis, FileText, PenLine, Receipt } from "lucide-react";
import { ErrorState } from "../components/kit/ErrorState";
import { EmptyState } from "../components/kit/EmptyState";
import { LoadingState } from "../components/kit/LoadingState";
import { PwaChrome } from "../components/PwaChrome";
import { t } from "../l10n/t";
import type { StringKey } from "../l10n/t";
import { canSignFor, familyStudentIds } from "../lib/account";
import { familyStudents } from "../lib/api";
import { supabase, isDemo } from "../lib/supabase";
import { schoolTimeZone } from "../lib/time";
import type { AccountContext, FamilyStudent } from "../lib/types";
import { useLoad } from "../lib/useLoad";
import { NoAccess } from "../shell/NoAccess";
import { FamilyStudentCtx, type FamilyStudentView } from "./context";

type FamilyPage = { path: string; labelKey: StringKey; icon: ReactNode; dock: boolean };

/** Family menu from UX plan §2. The phone dock shows the first three plus More. */
export const FAMILY_PAGES: readonly FamilyPage[] = [
  { path: "/family", labelKey: "family.nav.hours", icon: <Clock size={20} strokeWidth={1.8} aria-hidden />, dock: true },
  { path: "/family/sign", labelKey: "family.nav.signDrives", icon: <PenLine size={20} strokeWidth={1.8} aria-hidden />, dock: true },
  { path: "/family/lessons", labelKey: "family.nav.lessons", icon: <CalendarDays size={20} strokeWidth={1.8} aria-hidden />, dock: true },
  { path: "/family/billing", labelKey: "family.nav.billing", icon: <Receipt size={20} strokeWidth={1.8} aria-hidden />, dock: false },
  { path: "/family/documents", labelKey: "family.nav.documents", icon: <FileText size={20} strokeWidth={1.8} aria-hidden />, dock: false },
];

const STORE_KEY = "ll.familyStudent";

export type FamilyAppProps = {
  account: AccountContext | null;
  email: string | undefined;
  name: string;
  /** Also staff: show a link back to the desk. */
  isStaff: boolean;
  /** Render a desk path the family can't open (shows NoAccess in the family shell). */
  noAccess?: boolean;
  /** The family page routes (declared in `shell/AppRoutes.tsx`). */
  pages?: ReactNode;
};

function viewFor(student: FamilyStudent, account: AccountContext | null): FamilyStudentView {
  return {
    student,
    name: student.first_name,
    zone: schoolTimeZone(student.schools),
    canSign: canSignFor(account, student.id),
    self: account?.student === student.id && !account.family.some((link) => link.student_id === student.id),
  };
}

/** Names from the account context, for a student the students table didn't return. */
function fallbackStudent(account: AccountContext | null, id: string): FamilyStudent | null {
  const link = account?.family.find((row) => row.student_id === id);
  if (!link) return null;
  return { id, first_name: link.first_name, last_name: link.last_name, school_id: null, instructor_id: null, schools: null };
}

export default function FamilyApp(props: FamilyAppProps) {
  const ids = useMemo(() => familyStudentIds(props.account), [props.account]);
  const load = useLoad(() => familyStudents(supabase, ids), ids.join(","));
  const students = useMemo(() => {
    const found = load.data ?? [];
    return ids
      .map((id) => found.find((row) => row.id === id) ?? fallbackStudent(props.account, id))
      .filter((row): row is FamilyStudent => row !== null);
  }, [ids, load.data, props.account]);
  const [pickedId, setPickedId] = useState<string | null>(() => localStorage.getItem(STORE_KEY));
  const picked = students.find((row) => row.id === pickedId) ?? students[0] ?? null;
  const view = picked ? viewFor(picked, props.account) : null;

  function pick(id: string) {
    localStorage.setItem(STORE_KEY, id);
    setPickedId(id);
  }

  let body: ReactNode;
  if (props.noAccess) body = <NoAccess />;
  else if (load.error) body = <ErrorState message={load.error} onRetry={load.reload} />;
  else if (load.loading && !load.data) body = <LoadingState />;
  else if (!view) body = <EmptyState title={t("family.shell.noStudents.title")}>{t("family.shell.noStudents.body")}</EmptyState>;
  else
    body = (
      <FamilyStudentCtx.Provider value={view}>
        <Suspense fallback={<LoadingState />}>{props.pages}</Suspense>
      </FamilyStudentCtx.Provider>
    );

  return (
    <FamilyFrame {...props} students={students} pickedId={picked?.id ?? ""} onPick={pick}>
      {body}
    </FamilyFrame>
  );
}

function FamilyFrame({
  students,
  pickedId,
  onPick,
  email,
  name,
  isStaff,
  children,
}: FamilyAppProps & { students: FamilyStudent[]; pickedId: string; onPick: (id: string) => void; children: ReactNode }) {
  const location = useLocation();
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const display = name || email || "";

  useEffect(() => {
    setAccountOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountOpen && !moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAccountOpen(false);
      setMoreOpen(false);
    };
    const onDoc = (event: MouseEvent) => {
      if (accountOpen && !accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
    };
  }, [accountOpen, moreOpen]);

  const switcher =
    students.length > 1 ? (
      <select
        className="family-switch"
        aria-label={t("family.label.student")}
        value={pickedId}
        onChange={(event) => onPick(event.target.value)}
      >
        {students.map((row) => (
          <option key={row.id} value={row.id}>
            {t("family.shell.studentOption", { first: row.first_name, last: row.last_name })}
          </option>
        ))}
      </select>
    ) : null;

  const deskLink = isStaff ? (
    <Link className="btn sm" to="/">
      {t("family.button.desk")}
    </Link>
  ) : null;
  const signOut = (
    <button type="button" className="btn sm" onClick={() => void supabase.auth.signOut()}>
      {t("family.button.signOut")}
    </button>
  );
  const active = (path: string) => (path === "/family" ? location.pathname === "/family" : location.pathname.startsWith(path));

  return (
    <>
      <a className="skip-link" href="#main">
        {t("shell.skip")}
      </a>
      <PwaChrome />
      <div className="family">
        <header className="family-top" role="banner">
          <Link className="family-logo" to="/family" aria-label={t("family.shell.home")}>
            <img src="/brand/logo-on-light.svg" alt="" height={32} />
          </Link>
          <div className="family-top-switch">{switcher}</div>
          <div className="account family-account" ref={accountRef}>
            <button
              type="button"
              className="btn sm"
              aria-haspopup="true"
              aria-expanded={accountOpen}
              aria-controls="family-account-menu"
              onClick={() => setAccountOpen((value) => !value)}
            >
              {t("family.button.account")}
            </button>
            {accountOpen ? (
              <div
                className="account-menu family-account-menu"
                id="family-account-menu"
                role="group"
                aria-label={t("family.shell.account")}
              >
                <p className="account-name">{display}</p>
                {email && display !== email ? <p className="account-email">{email}</p> : null}
                {deskLink}
                {signOut}
              </div>
            ) : null}
          </div>
        </header>
        <nav className="family-tabs" aria-label={t("family.shell.menu")}>
          {FAMILY_PAGES.map((page) => (
            <NavLink key={page.path} to={page.path} end={page.path === "/family"} className={active(page.path) ? "active" : undefined}>
              {t(page.labelKey)}
            </NavLink>
          ))}
        </nav>
        <main id="main" className="family-main">
          {isDemo ? <div className="demo-banner">{t("shell.demo")}</div> : null}
          {children}
        </main>
      </div>
      <nav className="family-dock" aria-label={t("family.shell.dock")}>
        {FAMILY_PAGES.filter((page) => page.dock).map((page) => (
          <Link
            key={page.path}
            to={page.path}
            className={active(page.path) ? "active" : undefined}
            aria-current={active(page.path) ? "page" : undefined}
          >
            {page.icon}
            <span>{t(page.labelKey)}</span>
          </Link>
        ))}
        <button type="button" aria-expanded={moreOpen} aria-controls="family-more" onClick={() => setMoreOpen((value) => !value)}>
          <Ellipsis size={20} strokeWidth={1.8} aria-hidden />
          <span>{t("family.nav.more")}</span>
        </button>
      </nav>
      {moreOpen ? (
        <>
          <button type="button" className="family-sheet-bg" aria-label={t("family.button.closeMore")} onClick={() => setMoreOpen(false)} />
          <div className="family-sheet" id="family-more" role="dialog" aria-modal="true" aria-label={t("family.nav.more")}>
            {FAMILY_PAGES.filter((page) => !page.dock).map((page) => (
              <Link key={page.path} to={page.path} className="family-sheet-link">
                {page.icon}
                <span>{t(page.labelKey)}</span>
              </Link>
            ))}
            {deskLink}
            {signOut}
          </div>
        </>
      ) : null}
    </>
  );
}
