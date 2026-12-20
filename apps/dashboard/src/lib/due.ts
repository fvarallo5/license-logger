import { zonedParts } from "./time";

export type DueTone = "ok" | "warn" | "bad";

/** Whole days from today (in the school's time zone) to a `YYYY-MM-DD` or ISO date. Negative when past. */
export function daysUntil(date: string, timeZone: string, now: Date = new Date()): number {
  const p = zonedParts(now, timeZone);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) - today) / 86400000);
}

/** Past is red, within 30 days is amber, later is green. */
export function dueTone(days: number): DueTone {
  if (days < 0) return "bad";
  if (days <= 30) return "warn";
  return "ok";
}
