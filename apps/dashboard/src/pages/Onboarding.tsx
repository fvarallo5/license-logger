import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { createSchool } from "../lib/api";
import { useSession } from "../session";
import { t } from "../l10n";

export default function Onboarding({ onBack }: { onBack?: () => void } = {}) {
  const s = useSession();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const id = await createSchool(supabase, name.trim(), city.trim());
      s.selectSchool(id);
      await s.refreshSchools();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <h2>{t("onboard.title.page")}</h2>
        <p className="muted">
          {t("onboard.hint.owner")} {t("onboard.message.walkthrough")} {t("onboard.hint.invited", { email: s.session?.user.email ?? "" })}
        </p>
        {err && <div className="alert bad">{err}</div>}
        <div className="field">
          <label htmlFor="sn">{t("onboard.label.schoolName")}</label>
          <input id="sn" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        </div>
        <div className="field">
          <label htmlFor="sc">{t("onboard.label.city")}</label>
          <input id="sc" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t("onboard.example.city")} />
        </div>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {busy ? t("onboard.button.creating") : t("onboard.button.create")}
          </button>
          {onBack ? (
            <button type="button" className="btn" onClick={onBack}>
              {t("welcome.button.back")}
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => void supabase.auth.signOut()}>
              {t("onboard.button.signOut")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
