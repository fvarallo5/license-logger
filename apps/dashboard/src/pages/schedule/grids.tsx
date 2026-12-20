import { t } from "../../l10n";
import { lessonKindLabel } from "../../lib/labels";
import {
  GRID_END_HOUR,
  GRID_START_HOUR,
  HOUR_PX,
  blockReason,
  eventBox,
  hourIso,
  lessonsOnDay,
  monthCells,
  placeOverlaps,
  sameZoneDay,
  weekDays,
  zoneDay,
  type CalView,
  type ZoneDay,
} from "../../lib/scheduleView";
import { formatTime } from "../../lib/time";
import type { Lesson } from "../../lib/types";

export type Lane = { id: string; name: string; color: string };

const DAY_LABELS = [
  () => t("plan.day.button.mon"),
  () => t("plan.day.button.tue"),
  () => t("plan.day.button.wed"),
  () => t("plan.day.button.thu"),
  () => t("plan.day.button.fri"),
  () => t("plan.day.button.sat"),
  () => t("plan.day.button.sun"),
];

function hours(): number[] {
  return Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, index) => GRID_START_HOUR + index);
}

function studentName(lesson: Lesson, names: Record<string, string>): string {
  if (lesson.student_id && names[lesson.student_id]) return names[lesson.student_id];
  if (lesson.student_id) return t("board.card.label.student");
  return lesson.topic || t("cal.label.lesson");
}

function HourGutter({ day, zone }: { day: ZoneDay; zone: string }) {
  return (
    <div className="sched-hours" aria-hidden>
      {hours().map((hour) => (
        <div key={hour} className="sched-hour-label">
          {formatTime(hourIso(day, hour, zone), zone)}
        </div>
      ))}
    </div>
  );
}

function EventButton({
  lesson,
  names,
  zone,
  color,
  col,
  cols,
  onOpen,
  onHover,
}: {
  lesson: Lesson;
  names: Record<string, string>;
  zone: string;
  color: string;
  col: number;
  cols: number;
  onOpen: (lesson: Lesson) => void;
  onHover: (id: string | null) => void;
}) {
  const box = eventBox(lesson.start_at, lesson.end_at, zone);
  const blocked = lesson.kind === "blocked";
  const reason = blockReason(lesson.name, lessonKindLabel("blocked"));
  const who = blocked ? lessonKindLabel("blocked") : studentName(lesson, names);
  const when = formatTime(lesson.start_at, zone);
  return (
    <button
      type="button"
      className={blocked ? "sched-event is-block" : "sched-event"}
      data-start={lesson.start_at}
      style={{
        top: box.top,
        height: box.height,
        left: `calc(${(col / cols) * 100}% + 2px)`,
        width: `calc(${100 / cols}% - 4px)`,
        borderLeftColor: blocked ? undefined : color,
      }}
      aria-label={t("schedule.lesson.aria", { name: who, time: when })}
      onClick={() => onOpen(lesson)}
      onMouseEnter={() => onHover(lesson.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(lesson.id)}
      onBlur={() => onHover(null)}
    >
      <strong>{who}</strong>
      <span>{blocked && reason ? reason : when}</span>
    </button>
  );
}

function SlotColumn({
  day,
  zone,
  lessons,
  colorFor,
  laneId,
  onEmpty,
  onOpen,
  onHover,
  names,
}: {
  day: ZoneDay;
  zone: string;
  lessons: Lesson[];
  colorFor: (lesson: Lesson) => string;
  laneId?: string;
  onEmpty: (instructorId: string, start: string, end: string) => void;
  onOpen: (lesson: Lesson) => void;
  onHover: (id: string | null) => void;
  names: Record<string, string>;
}) {
  const placed = placeOverlaps(lessons);
  return (
    <div className={laneId ? "sched-lane" : "sched-day-col"} data-lane={laneId} style={{ height: hours().length * HOUR_PX }}>
      {hours().map((hour) => {
        const start = hourIso(day, hour, zone);
        const end = hourIso(day, hour + 1, zone);
        return (
          <button
            key={hour}
            type="button"
            className="sched-slot"
            style={{ top: (hour - GRID_START_HOUR) * HOUR_PX, height: HOUR_PX }}
            aria-label={t("schedule.slot.label.open", {
              time: formatTime(start, zone),
              name: laneId ? names[laneId] || "" : formatTime(start, zone),
            })}
            onClick={() => onEmpty(laneId ?? "", start, end)}
          />
        );
      })}
      {placed.map(({ item, col, cols }) => (
        <EventButton
          key={item.id}
          lesson={item}
          names={names}
          zone={zone}
          color={colorFor(item)}
          col={col}
          cols={cols}
          onOpen={onOpen}
          onHover={onHover}
        />
      ))}
    </div>
  );
}

export function ScheduleGrid({
  view,
  day,
  zone,
  lessons,
  lanes,
  names,
  onOpen,
  onEmpty,
  onHover,
  onPickDay,
}: {
  view: CalView;
  day: ZoneDay;
  zone: string;
  lessons: Lesson[];
  lanes: Lane[];
  names: Record<string, string>;
  onOpen: (lesson: Lesson) => void;
  onEmpty: (instructorId: string, start: string, end: string) => void;
  onHover: (id: string | null) => void;
  onPickDay: (day: ZoneDay) => void;
}) {
  const colorFor = (lesson: Lesson) => lanes.find((lane) => lane.id === lesson.instructor_id)?.color ?? "var(--brand)";
  if (view === "month") {
    const today = zoneDay(new Date(), zone);
    const cells = monthCells(day, zone);
    return (
      <div className="sched-month" data-testid="schedule-month">
        {DAY_LABELS.map((label) => (
          <div key={label()} className="sched-month-dow">
            {label()}
          </div>
        ))}
        {cells.map((cell) => {
          const rows = lessonsOnDay(lessons, cell.day, zone);
          const count = rows.length;
          const date = String(cell.day.day);
          const label =
            count === 0
              ? t("schedule.month.label.empty", { date })
              : count === 1
                ? t("schedule.month.label.one", { date })
                : t("schedule.month.label.many", { date, count });
          return (
            <button
              key={`${cell.day.year}-${cell.day.month}-${cell.day.day}`}
              type="button"
              className={`sched-month-day${cell.inMonth ? "" : " is-out"}${sameZoneDay(cell.day, today) ? " is-today" : ""}`}
              aria-label={label}
              onClick={() => onPickDay(cell.day)}
            >
              <span>{cell.day.day}</span>
              {count > 0 ? (
                <span className="sched-dots" aria-hidden>
                  {rows.slice(0, 3).map((lesson) => (
                    <i key={lesson.id} style={{ background: colorFor(lesson) }} />
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  if (view === "week") {
    const days = weekDays(day, zone);
    return (
      <div className="sched-scroll" data-testid="schedule-week">
        <div className="sched-week-grid">
          <div />
          {days.map((item, index) => (
            <div key={`${item.year}-${item.month}-${item.day}`} className="sched-day-head">
              {DAY_LABELS[index]()} {item.day}
            </div>
          ))}
          <HourGutter day={day} zone={zone} />
          {days.map((item) => (
            <SlotColumn
              key={`${item.year}-${item.month}-${item.day}`}
              day={item}
              zone={zone}
              lessons={lessonsOnDay(lessons, item, zone)}
              colorFor={colorFor}
              names={names}
              onEmpty={(instructorId, start, end) => onEmpty(instructorId, start, end)}
              onOpen={onOpen}
              onHover={onHover}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="sched-scroll" data-testid="schedule-day">
      <div className="sched-day-grid" style={{ ["--lanes" as string]: Math.max(lanes.length, 1) }}>
        <div />
        {lanes.map((lane) => (
          <div key={lane.id} className="sched-lane-head" style={{ borderBottomColor: lane.color }}>
            {lane.name}
          </div>
        ))}
        <HourGutter day={day} zone={zone} />
        {lanes.map((lane) => (
          <SlotColumn
            key={lane.id}
            day={day}
            zone={zone}
            laneId={lane.id}
            lessons={lessonsOnDay(
              lessons.filter((lesson) => lesson.instructor_id === lane.id),
              day,
              zone,
            )}
            colorFor={() => lane.color}
            names={{ ...names, [lane.id]: lane.name }}
            onEmpty={onEmpty}
            onOpen={onOpen}
            onHover={onHover}
          />
        ))}
      </div>
    </div>
  );
}
