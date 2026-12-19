import { Suspense, lazy } from "react";
import { t } from "./l10n/t";
import { configError } from "./lib/supabase";
import { useSession } from "./session";
import { ErrorBox, Loading } from "./components/ui";
import { AppRoutes } from "./shell/AppRoutes";

const AuthPage = lazy(() => import("./pages/Auth"));
const NewPasswordPage = lazy(() => import("./pages/Auth").then((m) => ({ default: m.NewPasswordPage })));
const Onboarding = lazy(() => import("./pages/Onboarding"));

function displayName(user: { email?: string; user_metadata?: { full_name?: unknown } } | null): string {
  const meta = user?.user_metadata?.full_name;
  if (typeof meta === "string" && meta.trim()) return meta.trim();
  return user?.email ?? "";
}

export default function App() {
  const s = useSession();
  if (configError)
    return (
      <main id="main">
        <ErrorBox error={configError} />
      </main>
    );
  if (!s.ready) return <Loading label={t("app.message.starting")} />;
  return (
    <Suspense fallback={<Loading label={t("shell.loading")} />}>
      {s.recovery ? (
        <NewPasswordPage />
      ) : !s.session ? (
        <AuthPage />
      ) : s.loadingSchools && !s.memberships.length ? (
        <Loading label={t("app.message.loadingSchool")} />
      ) : s.schoolError ? (
        <main id="main">
          <ErrorBox error={s.schoolError} onRetry={() => void s.refreshSchools()} />
        </main>
      ) : !s.current ? (
        <Onboarding />
      ) : (
        <AppRoutes
          current={s.current}
          memberships={s.memberships}
          email={s.session.user.email}
          name={displayName(s.session.user)}
          selectSchool={s.selectSchool}
        />
      )}
    </Suspense>
  );
}
