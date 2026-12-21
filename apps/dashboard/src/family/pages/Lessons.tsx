import { useState, type FormEvent } from "react";
import { Card } from "../../components/kit/Card";
import { EmptyState } from "../../components/kit/EmptyState";
import { InfoTip } from "../../components/kit/InfoTip";
import { NoticeBanner } from "../../components/kit/NoticeBanner";
import { PageHeader } from "../../components/kit/PageHeader";
import { ErrorBox } from "../../components/ui";
import { t } from "../../l10n/t";
import { friendly, requestSlot } from "../../lib/api";
import { label } from "../../lib/labels";
import { supabase } from "../../lib/supabase";
import { formatRange, wallTimeToUtc } from "../../lib/time";
import { useFamilyStudent } from "../context";

const LENGTHS = [60, 90, 120] as const;

/** UTC start and end for a wall-clock day and time in the school's zone, or null when the input is incomplete. */
export function requestWindow(day: string, time: string, minutes: number, zone: string): { start: Date; end: Date } | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const c = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !c || !(minutes > 0)) return null;
  const start = wallTimeToUtc(Number(d[1]), Number(d[2]), Number(d[3]), Number(c[1]), Number(c[2]), 0, zone);
  return { start, end: new Date(start.getTime() + minutes * 60_000) };
}

export default function Lessons() {
  const { student, name, zone, self } = useFamilyStudent();
  const school = student.schools;
  const fallback = school?.default_lesson_minutes ?? 60;
  const lengths = LENGTHS.includes(fallback as (typeof LENGTHS)[number]) ? LENGTHS : [fallback, ...LENGTHS];
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [minutes, setMinutes] = useState<number>(fallback);
  const [meet, setMeet] = useState<"lot" | "pickup">("lot");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const header = (
    <PageHeader title={t("family.title.lessons")} desc={self ? t("family.lessons.descSelf") : t("family.lessons.desc", { name })} />
  );

  if (!student.school_id || !school) {
    return (
      <>
        {header}
        <EmptyState title={t("family.lessons.title.noSchool")}>{t("family.lessons.empty.noSchool", { name })}</EmptyState>
      </>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const window = requestWindow(day, time, minutes, zone);
    if (!window || !student.school_id || !student.instructor_id) return;
    if (window.start.getTime() <= Date.now()) {
      setErr(t("family.lessons.error.past"));
      return;
    }
    setBusy(true);
    setErr(null);
    setSent(null);
    try {
      await requestSlot(supabase, {
        schoolId: student.school_id,
        studentId: student.id,
        instructorId: student.instructor_id,
        startAt: window.start.toISOString(),
        endAt: window.end.toISOString(),
        meet,
        note: note.trim(),
      });
      setSent(t("family.lessons.message.sent", { when: formatRange(window.start, window.end, zone) }));
      setNote("");
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {header}
      <Card title={t("family.lessons.title.upcoming")}>
        <EmptyState title={t("family.lessons.title.fromSchool")}>
          {school.phone
            ? t("family.lessons.empty.upcomingPhone", { school: school.name, phone: school.phone })
            : t("family.lessons.empty.upcoming", { school: school.name })}
        </EmptyState>
      </Card>
      <Card
        title={t("family.lessons.title.request")}
        actions={<InfoTip>{t("family.lessons.hint.zone", { zone: label("timeZone", zone) })}</InfoTip>}
      >
        {!student.instructor_id ? (
          <NoticeBanner tone="warn">{t("family.lessons.hint.noInstructor")}</NoticeBanner>
        ) : (
          <form className="family-form" onSubmit={(e) => void submit(e)}>
            {sent ? <NoticeBanner>{sent}</NoticeBanner> : null}
            {err ? <ErrorBox error={err} /> : null}
            <div className="field">
              <label htmlFor="family-day">{t("family.lessons.label.day")}</label>
              <input id="family-day" type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="family-time">{t("family.lessons.label.start")}</label>
              <input id="family-time" type="time" required step={900} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="family-length">{t("family.lessons.label.length")}</label>
              <select id="family-length" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {lengths.map((value) => (
                  <option key={value} value={value}>
                    {t("family.lessons.label.minutes", { minutes: value })}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="family-meet">{t("family.lessons.label.meet")}</label>
              <select id="family-meet" value={meet} onChange={(e) => setMeet(e.target.value === "pickup" ? "pickup" : "lot")}>
                <option value="lot">{label("meet", "lot")}</option>
                <option value="pickup">{label("meet", "pickup")}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="family-note">{t("family.lessons.label.note")}</label>
              <input id="family-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </div>
            <button type="submit" className="btn primary" disabled={busy || !day || !time}>
              {busy ? t("family.lessons.button.sending") : t("family.lessons.button.send")}
            </button>
          </form>
        )}
      </Card>
    </>
  );
}
