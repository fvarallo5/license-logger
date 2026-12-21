import { Suspense, lazy } from "react";
import { t } from "./l10n/t";
import { landingFor } from "./lib/account";
import { configError } from "./lib/supabase";
import { useSession } from "./session";
import { ErrorBox, Loading } from "./components/ui";
import { AppRoutes, FamilyRoutes } from "./shell/AppRoutes";

const AuthPage = lazy(() => import("./pages/Auth"));
const NewPasswordPage = lazy(() => import("./pages/Auth").then((m) => ({ default: m.NewPasswordPage })));
const Welcome = lazy(() => import("./pages/Welcome"));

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
  if (s.recovery || !s.session)
    return <Suspense fallback={<Loading label={t("shell.loading")} />}>{s.recovery ? <NewPasswordPage /> : <AuthPage />}</Suspense>;
  // Wait for the first lookup so a parent never flashes "Set up a driving school".
  if (!s.memberships.length && (s.loadingSchools || (!s.accountReady && !s.schoolError)))
    return <Loading label={t("app.message.loadingSchool")} />;
  if (s.schoolError)
    return (
      <main id="main">
        <ErrorBox error={s.schoolError} onRetry={() => void s.refreshSchools()} />
      </main>
    );
  const name = displayName(s.session.user);
  const email = s.session.user.email;
  const landing = landingFor(s.account, s.current !== null);
  return (
    <Suspense fallback={<Loading label={t("shell.loading")} />}>
      {landing === "desk" && s.current ? (
        <AppRoutes current={s.current} memberships={s.memberships} email={email} name={name} selectSchool={s.selectSchool} />
      ) : landing === "family" ? (
        <FamilyRoutes account={s.account} email={email} name={name} />
      ) : (
        <Welcome />
      )}
    </Suspense>
  );
}
