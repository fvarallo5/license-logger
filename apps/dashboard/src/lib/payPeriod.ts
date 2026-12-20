import { zonedParts } from "./time";

export type PeriodKind = "thisWeek" | "lastWeek" | "thisMonth" | "custom";
export type Period = { from: string; to: string };

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** `YYYY-MM-DD` dates in the school's timezone. Weeks run Monday to Sunday. */
export function periodFor(kind: Exclude<PeriodKind, "custom">, now: Date, timeZone: string): Period {
  const p = zonedParts(now, timeZone);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  if (kind === "thisMonth") {
    return { from: iso(Date.UTC(p.year, p.month - 1, 1)), to: iso(Date.UTC(p.year, p.month, 0)) };
  }
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  const monday = today - sinceMonday * DAY - (kind === "lastWeek" ? 7 * DAY : 0);
  return { from: iso(monday), to: iso(monday + 6 * DAY) };
}
