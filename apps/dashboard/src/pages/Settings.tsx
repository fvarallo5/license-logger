import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { updateSchool } from "../lib/api";
import { label } from "../lib/labels";
import { useSchool, useSession } from "../session";
import type { School } from "../lib/types";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { Card, ErrorBox, PageHeader } from "../components/ui";

const ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
];

export default function Settings() {
  const s = useSession();
  const school = useSchool().schools;
  if (!school) return <ErrorBox error={t("settings.error.load")} />;
  return <SettingsForm initial={school} refresh={s.refreshSchools} />;
}

function SettingsForm({ initial, refresh }: { initial: School; refresh: () => Promise<void> }) {
  const [f, setF] = useState<School>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof School>(k: K, v: School[K]) => setF({ ...f, [k]: v });
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await updateSchool(supabase, f);
      await refresh();
      setMsg(t("settings.label.saved"));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title={t("settings.title.page")} desc={t("settings.hint.subtitle")} />
      <form className="card" style={{ maxWidth: 640 }} onSubmit={save}>
        {msg && <div className="alert ok">{msg}</div>}
        {err && <ErrorBox error={err} />}
        <div className="field">
          <label htmlFor="n">{t("settings.label.name")}</label>
          <input id="n" required value={f.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="c">{t("settings.label.city")}</label>
            <input id="c" value={f.city} onChange={(e) => set("city", e.target.value)} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="p">{t("settings.label.phone")}</label>
            <input id="p" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="tz">{t("settings.label.timezone")}</label>
          <select id="tz" value={f.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {[...new Set([f.timezone, ...ZONES])].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </div>
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="dl">{t("settings.label.lessonMinutes")}</label>
            <input
              id="dl"
              type="number"
              min={15}
              max={480}
              value={f.default_lesson_minutes}
              onChange={(e) => set("default_lesson_minutes", Number(e.target.value))}
            />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="cw">{t("settings.label.cancelWindow")}</label>
            <input
              id="cw"
              type="number"
              min={0}
              max={168}
              value={f.cancel_window_hours}
              onChange={(e) => set("cancel_window_hours", Number(e.target.value))}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ws">{t("settings.label.whoStarts")}</label>
          <select id="ws" value={f.who_starts} onChange={(e) => set("who_starts", e.target.value)}>
            {[...new Set([f.who_starts, "instructor", "student", "either"])].map((v) => (
              <option key={v} value={v}>
                {label("whoStarts", v)}
              </option>
            ))}
          </select>
        </div>
        <button className="btn primary" disabled={busy}>
          {busy ? t("settings.button.saving") : t("settings.button.save")}
        </button>
      </form>
      <Card title={t("settings.title.coming")}>
        <InfoTip>{t("settings.message.coming")}</InfoTip>
      </Card>
    </>
  );
}
