/** School-zone clock. Every formatter takes an IANA timezone and uses `Intl` with `timeZone`. */

export type TimeInput = string | Date | number;

export type DateStyle = {
  weekday?: "short" | "long";
  month?: "short" | "long";
  day?: "numeric";
  year?: "numeric";
};

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function schoolTimeZone(schools: { timezone?: string | null } | null | undefined): string {
  const zone = schools?.timezone?.trim();
  return zone ? zone : "UTC";
}

function asDate(value: TimeInput): Date {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === "number") return new Date(value);
  return new Date(value);
}

type PartBag = Record<string, string>;

function parts(instant: Date, timeZone: string, options: Intl.DateTimeFormatOptions): PartBag {
  const bag: PartBag = {};
  for (const part of new Intl.DateTimeFormat("en-US", { ...options, timeZone }).formatToParts(instant)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return bag;
}

/** Wall-clock fields of an instant in `timeZone`. Hour is 0–23. */
export function zonedParts(
  instant: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const bag = parts(instant, timeZone, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  let hour = Number(bag.hour);
  let day = Number(bag.day);
  let month = Number(bag.month);
  let year = Number(bag.year);
  // Some engines emit 24:00 for midnight.
  if (hour === 24) {
    hour = 0;
    const next = nextCalendarDay(year, month, day);
    year = next.year;
    month = next.month;
    day = next.day;
  }
  return { year, month, day, hour, minute: Number(bag.minute), second: Number(bag.second) };
}

function nextCalendarDay(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + 1);
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

/** Milliseconds to add to UTC to get the zone's wall clock (east of UTC is positive). */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const wall = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - instant.getTime();
}

/** UTC instant for a wall-clock time in `timeZone`. A skipped DST hour lands on the later offset. */
export function wallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const first = zoneOffsetMs(new Date(guess), timeZone);
  let utc = guess - first;
  const secondOffset = zoneOffsetMs(new Date(utc), timeZone);
  if (secondOffset !== first) utc = guess - secondOffset;
  return new Date(utc);
}

function calendarOf(value: TimeInput, timeZone: string): { year: number; month: number; day: number } {
  if (typeof value === "string") {
    const match = DATE_ONLY.exec(value);
    if (match) return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }
  const wall = zonedParts(asDate(value), timeZone);
  return { year: wall.year, month: wall.month, day: wall.day };
}

/** Start (inclusive) and end (exclusive) of the calendar day in the school's zone. */
export function dayBounds(value: TimeInput, timeZone: string): { start: Date; end: Date } {
  const day = calendarOf(value, timeZone);
  const next = nextCalendarDay(day.year, day.month, day.day);
  return {
    start: wallTimeToUtc(day.year, day.month, day.day, 0, 0, 0, timeZone),
    end: wallTimeToUtc(next.year, next.month, next.day, 0, 0, 0, timeZone),
  };
}

function clock(instant: Date, timeZone: string): string {
  const bag = parts(instant, timeZone, { hour: "numeric", minute: "2-digit", hourCycle: "h12" });
  let hour = bag.hour ?? "";
  if (hour === "24") hour = "12";
  const minute = (bag.minute ?? "00").padStart(2, "0");
  const period = (bag.dayPeriod ?? "").toUpperCase();
  return period ? `${hour}:${minute} ${period}` : `${hour}:${minute}`;
}

/** `1:05 PM` in the school's zone. */
export function formatTime(value: TimeInput, timeZone: string): string {
  return clock(asDate(value), timeZone);
}

/** Calendar date. A `YYYY-MM-DD` string is that date, not UTC midnight shifted into the zone. */
export function formatDate(
  value: TimeInput,
  timeZone: string,
  style: DateStyle = { month: "short", day: "numeric", year: "numeric" },
): string {
  if (typeof value === "string" && DATE_ONLY.test(value) && !style.weekday) {
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    const noon = wallTimeToUtc(year, month, day, 12, 0, 0, timeZone);
    return formatDate(noon, timeZone, style);
  }
  const bag = parts(asDate(value), timeZone, {
    weekday: style.weekday,
    month: style.month,
    day: style.day,
    year: style.year,
  });
  if (style.month && style.year && !style.day && !style.weekday) return `${bag.month} ${bag.year}`;
  const dateBits = [bag.month, bag.day].filter(Boolean).join(" ");
  const dated = dateBits && bag.year ? `${dateBits}, ${bag.year}` : dateBits || bag.year || "";
  return [bag.weekday, dated].filter(Boolean).join(", ");
}

/** `Jan 15, 1:05 PM` in the school's zone. */
export function formatDateTime(value: TimeInput, timeZone: string): string {
  const instant = asDate(value);
  const date = formatDate(instant, timeZone, { month: "short", day: "numeric" });
  return `${date}, ${formatTime(instant, timeZone)}`;
}

/**
 * Same calendar day: `Jan 15, 9:00 AM – 10:30 AM`.
 * Otherwise both dates: `Jan 15, 9:00 AM – Jan 16, 10:30 AM`.
 */
export function formatRange(start: TimeInput, end: TimeInput, timeZone: string): string {
  const a = asDate(start);
  const b = asDate(end);
  const left = calendarOf(a, timeZone);
  const right = calendarOf(b, timeZone);
  const same = left.year === right.year && left.month === right.month && left.day === right.day;
  const startText = formatDateTime(a, timeZone);
  if (same) return `${startText} – ${formatTime(b, timeZone)}`;
  return `${startText} – ${formatDateTime(b, timeZone)}`;
}
