import { useEffect, useMemo, useState } from "react";
import { t } from "../l10n/t";
import type { Lesson } from "../lib/types";
import { addDays, startOfDay, statusColor, statusTone, weekStart } from "../lib/lessonPins";
import { lessonKindLabel, lessonStatusLabel, meetLabel } from "../lib/labels";
import { formatDate, formatTime, schoolTimeZone } from "../lib/time";
import { useSchool } from "../session";
import { Badge } from "./ui";

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function studentLabel(l: Lesson, names: Record<string, string>) {
  if (l.kind === "blocked") return l.name || t("cal.label.blocked");
  if (l.student_id && names[l.student_id]) return names[l.student_id];
  return l.topic || (l.kind ? lessonKindLabel(l.kind) : t("cal.label.lesson"));
}

/**
 * Option D week view: 7-day strip with lesson counts + selected day's cards.
 * Used for Week tab on desktop and mobile (everywhere).
 */
export function WeekStripView({
  lessons,
  names,
  anchor,
  selectedId,
  onSelect,
}: {
  lessons: Lesson[];
  names: Record<string, string>;
  anchor: Date;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const zone = schoolTimeZone(useSchool().schools);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor), i)), [anchor]);
  const today = useMemo(() => startOfDay(new Date()), []);
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));

  useEffect(() => {
    const inWeek = days.some((d) => sameDay(d, selectedDay));
    if (inWeek) return;
    const todayInWeek = days.find((d) => sameDay(d, today));
    setSelectedDay(todayInWeek ?? days[0]);
  }, [days, selectedDay, today]);

  const counts = useMemo(() => {
    return days.map((day) => lessons.filter((l) => sameDay(new Date(l.start_at), day)).length);
  }, [days, lessons]);

  const rows = useMemo(() => {
    return lessons
      .filter((l) => sameDay(new Date(l.start_at), selectedDay))
      .slice()
      .sort((a, b) => a.start_at.localeCompare(b.start_at));
  }, [lessons, selectedDay]);

  const dayTitle = formatDate(selectedDay, zone, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="ll-week-d" data-testid="week-strip-view">
      <div className="ll-week-d-strip" role="tablist" aria-label={t("cal.label.daysOfWeek")}>
        {days.map((day, i) => {
          const on = sameDay(day, selectedDay);
          const isToday = sameDay(day, today);
          const n = counts[i];
          return (
            <button
              key={day.toISOString()}
              type="button"
              role="tab"
              aria-selected={on}
              className={`ll-week-d-day${on ? " is-on" : ""}${isToday ? " is-today" : ""}`}
              onClick={() => setSelectedDay(startOfDay(day))}
            >
              <span className="ll-week-d-dow">{formatDate(day, zone, { weekday: "short" })}</span>
              <span className="ll-week-d-dom">{day.getDate()}</span>
              <span
                className="ll-week-d-cnt"
                aria-label={n === 1 ? t("cal.aria.lessonOne", { count: n }) : t("cal.aria.lessonMany", { count: n })}
              >
                {n}
                <span className="ll-week-d-cnt-lbl">{n === 1 ? t("cal.suffix.lesson") : t("cal.suffix.lessons")}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="ll-week-d-detail">
        <div className="ll-week-d-detail-h">
          <strong>{dayTitle}</strong>
          {sameDay(selectedDay, today) ? <span className="pill soft-ink">{t("cal.button.today")}</span> : null}
        </div>
        {rows.length === 0 ? (
          <p className="ll-cal-empty muted">{t("cal.empty.day")}</p>
        ) : (
          <ul className="ll-week-d-list">
            {rows.map((l) => {
              const on = selectedId === l.id;
              const color = statusColor(l.status);
              const student = studentLabel(l, names);
              const instructor = names[l.instructor_id] || t("label.role.instructor");
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    className={`ll-week-d-card${on ? " is-on" : ""}`}
                    style={{ borderLeftColor: color }}
                    onClick={() => onSelect(l.id)}
                  >
                    <span className="ll-week-d-time">
                      {formatTime(l.start_at, zone)}
                      <span className="muted"> – {formatTime(l.end_at, zone)}</span>
                    </span>
                    <span className="ll-week-d-copy">
                      <strong>{student}</strong>
                      <small className="muted">
                        {instructor}
                        {l.kind ? ` · ${lessonKindLabel(l.kind)}` : ""}
                        {l.meet ? ` · ${meetLabel(l.meet)}` : ""}
                      </small>
                    </span>
                    <Badge tone={statusTone(l.status)}>{lessonStatusLabel(l.status)}</Badge>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
