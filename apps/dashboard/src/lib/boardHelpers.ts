import type { Lesson } from "./types";
import { formatDate, formatTime } from "./time";

/** Monday 00:00 local of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function dayStart(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function dayEnd(d: Date): Date {
  const x = dayStart(d);
  x.setDate(x.getDate() + 1);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export type BoardView = "today" | "week";

export function rangeForView(view: BoardView, anchor: Date): { from: Date; to: Date } {
  if (view === "today") {
    const from = dayStart(anchor);
    return { from, to: dayEnd(anchor) };
  }
  const from = weekStart(anchor);
  return { from, to: addDays(from, 7) };
}

export interface BoardFilters {
  instructorId: string | "all";
  carId: string | "all";
  /** When set, force instructor filter (instructor role). */
  forceInstructorId?: string | null;
}

export function filterLessons(lessons: Lesson[], f: BoardFilters): Lesson[] {
  const instructor = f.forceInstructorId || (f.instructorId === "all" ? null : f.instructorId);
  const car = f.carId === "all" ? null : f.carId;
  return lessons.filter((l) => {
    if (instructor && l.instructor_id !== instructor) return false;
    if (car && (l.car_id ?? null) !== car) return false;
    return true;
  });
}

/** Start time only. Status used to jump ahead of earlier lessons (U05). */
export function sortBoardLessons(lessons: Lesson[]): Lesson[] {
  return [...lessons].sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export function isLive(lesson: Lesson, now = new Date()): boolean {
  if (lesson.kind === "blocked") return false;
  if (!["booked", "in_lesson"].includes(lesson.status)) return false;
  const start = new Date(lesson.start_at).getTime();
  const end = new Date(lesson.end_at).getTime();
  const t = now.getTime();
  return start <= t && t < end;
}

export function canMark(lesson: Lesson): boolean {
  if (lesson.kind === "blocked") return false;
  return lesson.status === "booked" || lesson.status === "in_lesson";
}

export function fmtTime(iso: string, timeZone: string): string {
  return formatTime(iso, timeZone);
}

export function fmtDayLabel(iso: string, timeZone: string): string {
  return formatDate(iso, timeZone, { weekday: "short", month: "short", day: "numeric" });
}
