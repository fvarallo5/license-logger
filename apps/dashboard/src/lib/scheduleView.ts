import type { Lesson } from "./types";
import { formatDate, wallTimeToUtc, zonedParts, type TimeInput } from "./time";

/** Day grid runs 7:00 AM through 9:00 PM in the school zone. */
export const GRID_START_HOUR = 7;
export const GRID_END_HOUR = 21;
export const HOUR_PX = 52;

export type CalView = "day" | "week" | "month";

export type ZoneDay = { year: number; month: number; day: number };

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function sortByStart<T extends { start_at: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export function isBlocked(lesson: Pick<Lesson, "kind">): boolean {
  return lesson.kind === "blocked";
}

/** Reason stored on a block. The title is always the "Blocked time" label, never a student. */
export function blockReason(name: string, blockedLabel: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.toLowerCase() === "blocked" || trimmed === blockedLabel) return "";
  return trimmed;
}

export function zoneDay(value: TimeInput, timeZone: string): ZoneDay {
  const parts = zonedParts(value instanceof Date ? value : new Date(value), timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

export function addZoneDays(day: ZoneDay, days: number): ZoneDay {
  const utc = new Date(Date.UTC(day.year, day.month - 1, day.day + days));
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

export function sameZoneDay(a: ZoneDay, b: ZoneDay): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

function weekday(day: ZoneDay, timeZone: string): number {
  const noon = wallTimeToUtc(day.year, day.month, day.day, 12, 0, 0, timeZone);
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(noon);
  return WEEKDAY_INDEX[name] ?? 0;
}

/** Monday of the week that contains `day`, in the school zone. */
export function weekStartDay(day: ZoneDay, timeZone: string): ZoneDay {
  const index = weekday(day, timeZone);
  const fromMonday = index === 0 ? 6 : index - 1;
  return addZoneDays(day, -fromMonday);
}

export function monthStartDay(day: ZoneDay): ZoneDay {
  return { year: day.year, month: day.month, day: 1 };
}

export function shiftDay(day: ZoneDay, view: CalView, dir: number, timeZone: string): ZoneDay {
  // Day and week steps are whole calendar days. The zone stays in the signature with rangeFor.
  void timeZone;
  if (view === "day") return addZoneDays(day, dir);
  if (view === "week") return addZoneDays(day, dir * 7);
  const monthIndex = day.year * 12 + (day.month - 1) + dir;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(day.day, last) };
}

export function rangeFor(view: CalView, day: ZoneDay, timeZone: string): { from: Date; to: Date } {
  if (view === "day") {
    const next = addZoneDays(day, 1);
    return {
      from: wallTimeToUtc(day.year, day.month, day.day, 0, 0, 0, timeZone),
      to: wallTimeToUtc(next.year, next.month, next.day, 0, 0, 0, timeZone),
    };
  }
  if (view === "week") {
    const start = weekStartDay(day, timeZone);
    const end = addZoneDays(start, 7);
    return {
      from: wallTimeToUtc(start.year, start.month, start.day, 0, 0, 0, timeZone),
      to: wallTimeToUtc(end.year, end.month, end.day, 0, 0, 0, timeZone),
    };
  }
  const start = monthStartDay(day);
  const nextMonth = shiftDay(start, "month", 1, timeZone);
  return {
    from: wallTimeToUtc(start.year, start.month, start.day, 0, 0, 0, timeZone),
    to: wallTimeToUtc(nextMonth.year, nextMonth.month, nextMonth.day, 0, 0, 0, timeZone),
  };
}

export function rangeLabel(view: CalView, day: ZoneDay, timeZone: string, span: (start: string, end: string) => string): string {
  const noon = wallTimeToUtc(day.year, day.month, day.day, 12, 0, 0, timeZone);
  if (view === "day") return formatDate(noon, timeZone, { weekday: "short", month: "short", day: "numeric" });
  if (view === "month") return formatDate(noon, timeZone, { month: "long", year: "numeric" });
  const start = weekStartDay(day, timeZone);
  const end = addZoneDays(start, 6);
  const startNoon = wallTimeToUtc(start.year, start.month, start.day, 12, 0, 0, timeZone);
  const endNoon = wallTimeToUtc(end.year, end.month, end.day, 12, 0, 0, timeZone);
  return span(
    formatDate(startNoon, timeZone, { month: "short", day: "numeric" }),
    formatDate(endNoon, timeZone, { month: "short", day: "numeric" }),
  );
}

export function hourIso(day: ZoneDay, hour: number, timeZone: string): string {
  return wallTimeToUtc(day.year, day.month, day.day, hour, 0, 0, timeZone).toISOString();
}

export function toLocalInput(iso: string, timeZone: string): string {
  const parts = zonedParts(new Date(iso), timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function fromLocalInput(value: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return "";
  return wallTimeToUtc(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), 0, timeZone).toISOString();
}

export function eventBox(startIso: string, endIso: string, timeZone: string): { top: number; height: number } {
  const start = zonedParts(new Date(startIso), timeZone);
  const end = zonedParts(new Date(endIso), timeZone);
  const startMin = start.hour * 60 + start.minute;
  let endMin = end.hour * 60 + end.minute;
  if (end.day !== start.day || end.month !== start.month || end.year !== start.year) endMin = GRID_END_HOUR * 60;
  if (endMin <= startMin) endMin = startMin + 60;
  const gridStart = GRID_START_HOUR * 60;
  const gridEnd = GRID_END_HOUR * 60;
  const topMin = Math.max(0, startMin - gridStart);
  const bottomMin = Math.min(gridEnd - gridStart, Math.max(topMin + 30, endMin - gridStart));
  return { top: (topMin / 60) * HOUR_PX, height: ((bottomMin - topMin) / 60) * HOUR_PX };
}

export type Placed<T> = { item: T; col: number; cols: number };

/** Side-by-side columns for lessons that overlap on one lane or day. */
export function placeOverlaps<T extends { start_at: string; end_at: string }>(items: readonly T[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const placed: Placed<T>[] = [];
  const active: { end: string; col: number }[] = [];
  for (const item of sorted) {
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].end <= item.start_at) active.splice(i, 1);
    }
    const used = new Set(active.map((row) => row.col));
    let col = 0;
    while (used.has(col)) col += 1;
    active.push({ end: item.end_at, col });
    placed.push({ item, col, cols: 1 });
  }
  return placed.map((entry) => {
    const overlaps = placed.filter((other) => other.item.start_at < entry.item.end_at && entry.item.start_at < other.item.end_at);
    const cols = overlaps.reduce((max, other) => Math.max(max, other.col), 0) + 1;
    return { ...entry, cols };
  });
}

export function weekDays(day: ZoneDay, timeZone: string): ZoneDay[] {
  const start = weekStartDay(day, timeZone);
  return Array.from({ length: 7 }, (_, index) => addZoneDays(start, index));
}

export function monthCells(day: ZoneDay, timeZone: string): { day: ZoneDay; inMonth: boolean }[] {
  const start = monthStartDay(day);
  const gridStart = weekStartDay(start, timeZone);
  return Array.from({ length: 42 }, (_, index) => {
    const cell = addZoneDays(gridStart, index);
    return { day: cell, inMonth: cell.month === day.month && cell.year === day.year };
  });
}

export function lessonsOnDay(lessons: readonly Lesson[], day: ZoneDay, timeZone: string): Lesson[] {
  return sortByStart(lessons.filter((lesson) => sameZoneDay(zoneDay(lesson.start_at, timeZone), day)));
}

export function laneColor(index: number): string {
  return `var(--lane-${(index % 8) + 1})`;
}
