import { lazy, Suspense } from "react";
import { t } from "../l10n/t";
import type { Lesson } from "../lib/types";
import { addDays, startOfDay, statusColor, statusTone, weekStart } from "../lib/lessonPins";
import { lessonKindLabel, lessonStatusLabel, meetLabel } from "../lib/labels";
import { formatDate, formatTime, schoolTimeZone } from "../lib/time";
import { useSchool } from "../session";
import { Badge } from "./ui";
import { WeekStripView } from "./WeekStripView";

export type CalView = "day" | "week" | "month";

const LessonCalendarGrid = lazy(() => import("./LessonCalendarGrid"));

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function headerLabel(view: CalView, anchor: Date, zone: string): string {
  if (view === "month") return formatDate(anchor, zone, { month: "long", year: "numeric" });
  if (view === "day") return formatDate(anchor, zone, { weekday: "short", month: "short", day: "numeric" });
  const start = weekStart(anchor);
  const end = addDays(start, 6);
  return `${formatDate(start, zone, { month: "short", day: "numeric" })} – ${formatDate(end, zone, { month: "short", day: "numeric", year: "numeric" })}`;
}

function shiftAnchor(view: CalView, anchor: Date, dir: -1 | 1): Date {
  if (view === "day") return addDays(anchor, dir);
  if (view === "week") return addDays(anchor, dir * 7);
  const d = new Date(anchor);
  d.setMonth(d.getMonth() + dir);
  return d;
}

/** Mobile day list (no FullCalendar). Week uses WeekStripView instead. */
function LessonList({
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
  const day = startOfDay(anchor);
  const rows = lessons
    .filter((l) => sameDay(new Date(l.start_at), day))
    .slice()
    .sort((a, b) => a.start_at.localeCompare(b.start_at));

  return (
    <div className="ll-cal-grid day">
      <div className="ll-cal-day">
        {rows.length === 0 ? (
          <p className="ll-cal-empty muted">{t("cal.empty.none")}</p>
        ) : (
          <ul className="ll-cal-list">
            {rows.map((l) => {
              const on = selectedId === l.id;
              const color = statusColor(l.status);
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    className={`ll-cal-item${on ? " is-on" : ""}`}
                    style={{ borderLeftColor: color }}
                    onClick={() => onSelect(l.id)}
                  >
                    <span className="ll-cal-time">{formatTime(l.start_at, zone)}</span>
                    <span className="ll-cal-dot" style={{ background: color }} aria-hidden />
                    <span className="ll-cal-copy">
                      <strong>{l.topic || (l.kind ? lessonKindLabel(l.kind) : t("cal.label.lesson"))}</strong>
                      <small className="muted">
                        {names[l.instructor_id] || t("label.role.instructor")}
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

export function LessonCalendar({
  lessons,
  names,
  view,
  onViewChange,
  anchor,
  onAnchorChange,
  selectedId,
  onSelect,
  mode = "grid",
}: {
  lessons: Lesson[];
  names: Record<string, string>;
  view: CalView;
  onViewChange: (v: CalView) => void;
  anchor: Date;
  onAnchorChange: (d: Date) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpen?: (lesson: Lesson) => void;
  /** `grid` = FullCalendar for day/month (desktop); `list` = day list (mobile). Week is always strip (D). */
  mode?: "grid" | "list";
}) {
  const zone = schoolTimeZone(useSchool().schools);
  const views: CalView[] = mode === "list" ? ["day", "week"] : ["day", "week", "month"];

  function renderBody() {
    if (view === "week") {
      return <WeekStripView lessons={lessons} names={names} anchor={anchor} selectedId={selectedId} onSelect={onSelect} />;
    }
    if (mode === "list") {
      return <LessonList lessons={lessons} names={names} anchor={anchor} selectedId={selectedId} onSelect={onSelect} />;
    }
    return (
      <Suspense fallback={<div className="ll-fc-loading muted">{t("cal.message.loadingCalendar")}</div>}>
        <LessonCalendarGrid lessons={lessons} names={names} view={view} anchor={anchor} selectedId={selectedId} onSelect={onSelect} />
      </Suspense>
    );
  }

  return (
    <div className={`ll-cal ll-cal-${mode}`}>
      <div className="ll-cal-toolbar">
        <div className="seg" aria-label={t("cal.label.range")}>
          {views.map((v) => (
            <button key={v} type="button" aria-pressed={view === v} className={view === v ? "on" : ""} onClick={() => onViewChange(v)}>
              {v === "day" ? t("cal.tab.day") : v === "week" ? t("cal.tab.week") : t("cal.tab.month")}
            </button>
          ))}
        </div>
        <div className="ll-cal-nav">
          <button
            type="button"
            className="btn sm"
            aria-label={t("kit.button.previous")}
            onClick={() => onAnchorChange(shiftAnchor(view, anchor, -1))}
          >
            ←
          </button>
          <span className="pill soft-ink ll-cal-title">{headerLabel(view, anchor, zone)}</span>
          <button
            type="button"
            className="btn sm"
            aria-label={t("kit.button.next")}
            onClick={() => onAnchorChange(shiftAnchor(view, anchor, 1))}
          >
            →
          </button>
          <button type="button" className="btn sm" onClick={() => onAnchorChange(new Date())}>
            {t("cal.button.today")}
          </button>
        </div>
      </div>

      {renderBody()}
    </div>
  );
}
