import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { useSession } from "../session";
import { t } from "../l10n";

type Mode = "signin" | "signup" | "reset";
const siteUrl = () => (import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin;

export default function AuthPage() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [signupDone, setSignupDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error(t("auth.error.shortPassword"));
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: siteUrl(), data: { full_name: name, account_type: "school" } },
        });
        if (error) throw error;
        if (!data.session) {
          setSignupDone(true);
          setMsg({ tone: "ok", text: t("auth.hint.confirmEmail") });
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: siteUrl() });
        if (error) throw error;
        setMsg({ tone: "ok", text: t("auth.hint.resetSent") });
      }
    } catch (err) {
      setMsg({ tone: "bad", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const title = { signin: t("auth.title.signIn"), signup: t("auth.title.signUp"), reset: t("auth.title.reset") }[mode];
  const showName = mode === "signup";
  const showPassword = mode !== "reset";
  const showBack = mode !== "signin";
  const showForgot = mode === "signin";
  const submitLabel =
    busy || signupDone
      ? t("auth.button.wait")
      : mode === "signin"
        ? t("auth.button.signIn")
        : mode === "signup"
          ? t("auth.button.createAccount")
          : t("auth.button.sendReset");
  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <img className="auth-logo" src="/brand/logo-on-light.svg" alt={t("auth.label.logo")} />
        <h2 style={{ marginTop: 0 }}>{title}</h2>
        {msg && (
          <div className={`alert ${msg.tone} ${signupDone ? "alert-lg" : ""}`} role="alert">
            {msg.text}
            {signupDone && (
              <div className="row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setMode("signin");
                    setSignupDone(false);
                    setMsg(null);
                  }}
                >
                  {t("auth.button.back")}
                </button>
              </div>
            )}
          </div>
        )}
        {showName && (
          <div className="field">
            <label htmlFor="name">{t("auth.label.name")}</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} required disabled={signupDone} />
          </div>
        )}
        <div className="field">
          <label htmlFor="email">{t("auth.label.email")}</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={signupDone}
          />
        </div>
        {showPassword && (
          <div className="field">
            <label htmlFor="pw">{t("auth.label.password")}</label>
            <input
              id="pw"
              disabled={signupDone}
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        )}
        <button className="btn primary" style={{ width: "100%" }} disabled={busy || signupDone}>
          {submitLabel}
        </button>
        <div className="row" style={{ justifyContent: "space-between", marginTop: 12 }}>
          {showBack ? (
            <button type="button" className="btn link" onClick={() => setMode("signin")}>
              {t("auth.button.back")}
            </button>
          ) : (
            <button type="button" className="btn link" onClick={() => setMode("signup")}>
              {t("auth.button.newSchool")} {t("auth.button.createAccount")}
            </button>
          )}
          {showForgot && (
            <button type="button" className="btn link" onClick={() => setMode("reset")}>
              {t("auth.button.forgot")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export function NewPasswordPage() {
  const { clearRecovery } = useSession();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setErr(error.message);
    else clearRecovery();
  }
  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <img className="auth-logo" src="/brand/logo-on-light.svg" alt={t("auth.label.logo")} />
        <h2>{t("auth.title.newPassword")}</h2>
        {err && <div className="alert bad">{err}</div>}
        <div className="field">
          <label htmlFor="npw">{t("auth.label.newPassword")}</label>
          <input id="npw" type="password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required />
        </div>
        <button className="btn primary" disabled={busy}>
          {t("auth.button.savePassword")}
        </button>
      </form>
    </div>
  );
}
