import { createContext, Suspense, lazy, useContext, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Loading } from "../components/ui";
import { t } from "../l10n/t";
import type { AccountContext, Membership } from "../lib/types";
import { useOptionalSession } from "../session";
import { DeskShell } from "./Shell";
import { NoAccess } from "./NoAccess";
import { HelpPage, MyPayPage } from "./placeholders";
import { canOpen, matchPage, REDIRECTS, routePaths } from "./pages";

const Today = lazy(() => import("../pages/Today"));
const Attention = lazy(() => import("../pages/Attention"));
const Schedule = lazy(() => import("../pages/Schedule"));
const Students = lazy(() => import("../pages/Students"));
const StudentDetail = lazy(() => import("../pages/StudentDetail"));
const SignOffs = lazy(() => import("../pages/SignOffs"));
const People = lazy(() => import("../pages/People"));
const Settings = lazy(() => import("../pages/Settings"));
const Packages = lazy(() => import("../pages/Packages"));
const Pay = lazy(() => import("../pages/Pay"));
const Fleet = lazy(() => import("../pages/Fleet"));
const Payouts = lazy(() => import("../pages/Payouts"));
const FamilyApp = lazy(() => import("../family/FamilyApp"));
const FamilyHours = lazy(() => import("../family/pages/Hours"));
const FamilySignDrives = lazy(() => import("../family/pages/SignDrives"));
const FamilyLessons = lazy(() => import("../family/pages/Lessons"));
const FamilyBilling = lazy(() => import("../family/pages/Billing"));
const FamilyDocuments = lazy(() => import("../family/pages/Documents"));

export type AppRouteProps = {
  current: Membership;
  memberships: Membership[];
  email: string | undefined;
  name: string;
  selectSchool: (id: string) => void;
};

const DeskContext = createContext<AppRouteProps | null>(null);

function useDesk(): AppRouteProps {
  const value = useContext(DeskContext);
  if (!value) throw new Error("Desk routes rendered outside AppRoutes");
  return value;
}

function pageElement(id: string): ReactNode {
  switch (id) {
    case "today":
      return <Today />;
    case "attention":
      return <Attention />;
    case "schedule-calendar":
      return <Schedule />;
    case "students-enrolled":
      return <Students />;
    case "student-detail":
      return <StudentDetail />;
    case "sign-offs":
      return <SignOffs />;
    case "money-invoices":
      return <Pay />;
    case "money-packages":
      return <Packages />;
    case "money-instructor-pay":
      return <Payouts />;
    case "my-pay":
      return <MyPayPage />;
    case "staff":
      return <People />;
    case "cars":
      return <Fleet />;
    case "settings":
      return <Settings />;
    case "settings-integrations":
      return <Settings />;
    case "help":
      return <HelpPage />;
    default:
      return <Navigate to="/" replace />;
  }
}

/**
 * Staff who are also a parent (or a student) open the family page from the account menu.
 * Staff with no linked teen (the website's `/portal` link) see its empty state and a link back.
 */
function StaffFamilyView() {
  const { email, name } = useDesk();
  const account = useOptionalSession()?.account ?? null;
  return <FamilyApp account={account} email={email} name={name} isStaff pages={familyPages()} />;
}

/** Pages under `/family` (UX plan §2, Family). Rendered inside the family shell. */
function familyPages(): ReactNode {
  return (
    <Routes>
      <Route index element={<FamilyHours />} />
      <Route path="sign" element={<FamilySignDrives />} />
      <Route path="lessons" element={<FamilyLessons />} />
      <Route path="billing" element={<FamilyBilling />} />
      <Route path="documents" element={<FamilyDocuments />} />
      <Route path="*" element={<Navigate to="/family" replace />} />
    </Routes>
  );
}

export type FamilyRouteProps = { account: AccountContext | null; email: string | undefined; name: string };

/** A desk path (`/students`) shows NoAccess in the family shell. Anything else goes to `/family`. */
function FamilyDeskPath(props: FamilyRouteProps) {
  const location = useLocation();
  if (location.pathname !== "/" && matchPage(location.pathname, location.search)) return <FamilyApp {...props} isStaff={false} noAccess />;
  return <Navigate to="/family" replace />;
}

/** Routes for a person with no school role: a parent, or a student signed in on the web. */
export function FamilyRoutes(props: FamilyRouteProps) {
  return (
    <Suspense fallback={<Loading label={t("shell.loading")} />}>
      <Routes>
        <Route path="/family/*" element={<FamilyApp {...props} isStaff={false} pages={familyPages()} />} />
        <Route path="*" element={<FamilyDeskPath {...props} />} />
      </Routes>
    </Suspense>
  );
}

function GuardedOutlet() {
  const { current } = useDesk();
  const location = useLocation();
  const page = matchPage(location.pathname, location.search);
  if (page && !canOpen(page, current)) return <NoAccess />;
  return <Outlet />;
}

function DeskLayout() {
  const props = useDesk();
  return (
    <DeskShell {...props}>
      <Suspense fallback={<Loading label={t("shell.loading")} />}>
        <Outlet />
      </Suspense>
    </DeskShell>
  );
}

export function AppRoutes(props: AppRouteProps) {
  return (
    <DeskContext.Provider value={props}>
      <Routes>
        <Route
          path="/family/*"
          element={
            <Suspense fallback={<Loading label={t("shell.loading")} />}>
              <StaffFamilyView />
            </Suspense>
          }
        />
        {REDIRECTS.map((redirect) => (
          <Route key={redirect.from} path={redirect.from} element={<Navigate to={redirect.to} replace />} />
        ))}
        <Route element={<DeskLayout />}>
          <Route element={<GuardedOutlet />}>
            {routePaths().map((route) => (
              <Route key={route.path} path={route.path} element={pageElement(route.page.id)} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </DeskContext.Provider>
  );
}
