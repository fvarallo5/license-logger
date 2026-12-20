import { createContext, Suspense, lazy, useContext, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { Loading } from "../components/ui";
import { t } from "../l10n/t";
import type { Membership } from "../lib/types";
import { DeskShell } from "./Shell";
import { NoAccess } from "./NoAccess";
import { HelpPage, MyPayPage, ScheduleRequestsPage } from "./placeholders";
import { canOpen, matchPage, REDIRECTS, routePaths } from "./pages";

const Today = lazy(() => import("../pages/Today"));
const Attention = lazy(() => import("../pages/Attention"));
const Board = lazy(() => import("../pages/Board"));
const Plan = lazy(() => import("../pages/Plan"));
const Students = lazy(() => import("../pages/Students"));
const StudentDetail = lazy(() => import("../pages/StudentDetail"));
const Drives = lazy(() => import("../pages/Drives"));
const People = lazy(() => import("../pages/People"));
const Settings = lazy(() => import("../pages/Settings"));
const QuickBooks = lazy(() => import("../pages/QuickBooks"));
const Packages = lazy(() => import("../pages/Packages"));
const Pay = lazy(() => import("../pages/Pay"));
const Fleet = lazy(() => import("../pages/Fleet"));
const Payouts = lazy(() => import("../pages/Payouts"));
const PortalApp = lazy(() => import("../pages/portal/PortalApp"));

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

function ScheduleEntry() {
  const [params] = useSearchParams();
  const tab = params.get("tab");
  if (tab === "availability") return <Plan />;
  if (tab === "requests") return <ScheduleRequestsPage />;
  return <Board />;
}

function pageElement(id: string): ReactNode {
  switch (id) {
    case "today":
      return <Today />;
    case "attention":
      return <Attention />;
    case "schedule-calendar":
      return <ScheduleEntry />;
    case "students-enrolled":
      return <Students />;
    case "student-detail":
      return <StudentDetail />;
    case "sign-offs":
      return <Drives />;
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
      return <QuickBooks />;
    case "help":
      return <HelpPage />;
    default:
      return <Navigate to="/" replace />;
  }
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
              <PortalApp />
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
