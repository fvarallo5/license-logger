import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ErrorBox } from "../components/ui";
import { t } from "../l10n/t";
import { friendly, redeemFamilyInvite, type RedeemStatus } from "../lib/api";
import { supabase } from "../lib/supabase";
import { useSession } from "../session";
import Onboarding from "./Onboarding";

const ERRORS: Record<Exclude<RedeemStatus, "ok">, Parameters<typeof t>[0]> = {
  invalid: "welcome.error.invalid",
  expired: "welcome.error.expired",
  rate_limited: "welcome.error.rateLimited",
  own_code: "welcome.error.ownCode",
  needs_account: "welcome.error.needsAccount",
};

/** Signed in with no school and no linked student: set up a school, or join as family with an invite code. */
export default function Welcome() {
  const [mode, setMode] = useState<"pick" | "school" | "family">("pick");
  if (mode === "school") return <Onboarding onBack={() => setMode("pick")} />;
  if (mode === "family") return <InviteCode onBack={() => setMode("pick")} />;
  return (
    <main id="main" className="auth-wrap">
      <div className="card auth-card welcome-card">
        <img className="welcome-logo" src="/brand/logo-on-light.svg" alt={t("welcome.label.logo")} height={36} />
        <h1>{t("welcome.title.page")}</h1>
        <div className="welcome-choices">
          <button type="button" className="btn primary" onClick={() => setMode("school")}>
            {t("welcome.button.school")}
          </button>
          <button type="button" className="btn" onClick={() => setMode("family")}>
            {t("welcome.button.family")}
          </button>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => void supabase.auth.signOut()}>
          {t("welcome.button.signOut")}
        </button>
      </div>
    </main>
  );
}

function InviteCode({ onBack }: { onBack: () => void }) {
  const s = useSession();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const status = await redeemFamilyInvite(supabase, code);
      if (status !== "ok") {
        setErr(t(ERRORS[status] ?? "welcome.error.invalid"));
        return;
      }
      await s.refreshSchools();
      navigate("/family", { replace: true });
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" className="auth-wrap">
      <form className="card auth-card" onSubmit={(e) => void submit(e)}>
        <h1>{t("welcome.title.invite")}</h1>
        {err ? <ErrorBox error={err} /> : null}
        <div className="field">
          <label htmlFor="invite-code">{t("welcome.label.code")}</label>
          <input
            id="invite-code"
            value={code}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            required
            minLength={4}
            onChange={(e) => setCode(e.target.value)}
          />
          <small className="muted">{t("welcome.hint.code")}</small>
        </div>
        <div className="row">
          <button type="submit" className="btn primary" disabled={busy || code.trim().length < 4}>
            {busy ? t("welcome.button.joining") : t("welcome.button.join")}
          </button>
          <button type="button" className="btn" onClick={onBack}>
            {t("welcome.button.back")}
          </button>
        </div>
      </form>
    </main>
  );
}
