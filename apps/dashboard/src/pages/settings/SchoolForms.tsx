import { useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import { friendly, updateSchool } from "../../lib/api";
import { label, timeZoneLabels } from "../../lib/labels";
import { useSession } from "../../session";
import type { School } from "../../lib/types";
import { t } from "../../l10n";
import { InfoTip } from "../../components/kit/InfoTip";
import { Card, ErrorBox } from "../../components/ui";

const US_ZONES = Object.keys(timeZoneLabels);

/** "America/Puerto_Rico" -> "Puerto Rico". Only used for a saved zone that isn't in the US list. */
function zoneFallback(zone: string): string {
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

/** Shared save flow: both sections send the whole school row to the same RPC. */
function SchoolForm({
  school,
  title,
  children,
}: {
  school: School;
  title: string;
  children: (f: School, set: <K extends keyof School>(k: K, v: School[K]) => void) => ReactNode;
}) {
  const session = useSession();
  const [f, setF] = useState<School>(school);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof School>(k: K, v: School[K]) => setF((prev) => ({ ...prev, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await updateSchool(supabase, f);
      await session.refreshSchools();
      setMsg(t("settings.label.saved"));
    } catch (x) {
      setErr(friendly(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={title}>
      <form onSubmit={save} style={{ maxWidth: 560 }}>
        {msg && (
          <div className="alert ok" role="status">
            {msg}
          </div>
        )}
        {err && <ErrorBox error={err} />}
        {children(f, set)}
        <button className="btn primary" disabled={busy}>
          {busy ? t("settings.button.saving") : t("settings.button.save")}
        </button>
      </form>
    </Card>
  );
}

export function ProfileSection({ school }: { school: School }) {
  return (
    <SchoolForm school={school} title={t("settings.title.profile")}>
      {(f, set) => (
        <>
          <div className="field">
            <label htmlFor="school-name">{t("settings.label.name")}</label>
            <input id="school-name" required value={f.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="school-city">{t("settings.label.city")}</label>
              <input id="school-city" value={f.city} onChange={(e) => set("city", e.target.value)} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="school-phone">{t("settings.label.phone")}</label>
              <input id="school-phone" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="school-tz">{t("settings.label.timezone")}</label>
            <select id="school-tz" value={f.timezone} onChange={(e) => set("timezone", e.target.value)}>
              <optgroup label={t("settings.group.us")}>
                {US_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {label("timeZone", z)}
                  </option>
                ))}
              </optgroup>
              {!US_ZONES.includes(f.timezone) && (
                <optgroup label={t("settings.group.other")}>
                  <option value={f.timezone}>{zoneFallback(f.timezone)}</option>
                </optgroup>
              )}
            </select>
          </div>
        </>
      )}
    </SchoolForm>
  );
}

export function BookingSection({ school }: { school: School }) {
  return (
    <SchoolForm school={school} title={t("settings.title.booking")}>
      {(f, set) => (
        <>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="booking-minutes">{t("settings.label.lessonMinutes")}</label>
              <input
                id="booking-minutes"
                type="number"
                min={15}
                max={480}
                value={f.default_lesson_minutes}
                onChange={(e) => set("default_lesson_minutes", Number(e.target.value))}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <div className="row">
                <label htmlFor="booking-cancel">{t("settings.label.cancelWindow")}</label>
                <InfoTip>{t("settings.message.cancelWindow")}</InfoTip>
              </div>
              <input
                id="booking-cancel"
                type="number"
                min={0}
                max={168}
                value={f.cancel_window_hours}
                onChange={(e) => set("cancel_window_hours", Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="booking-starts">{t("settings.label.whoStarts")}</label>
            <select id="booking-starts" value={f.who_starts} onChange={(e) => set("who_starts", e.target.value)}>
              {[...new Set([f.who_starts, "instructor", "student", "either"])].map((v) => (
                <option key={v} value={v}>
                  {label("whoStarts", v)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </SchoolForm>
  );
}
