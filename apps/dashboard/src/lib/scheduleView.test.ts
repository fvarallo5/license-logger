import { describe, expect, it } from "vitest";
import { blockReason, lessonsOnDay, placeOverlaps, rangeFor, sortByStart, weekStartDay, zoneDay } from "./scheduleView";
import type { Lesson } from "./types";

const zone = "America/Chicago";

function lesson(id: string, start: string, end: string, status = "booked"): Lesson {
  return {
    id,
    school_id: "s",
    student_id: "st",
    instructor_id: "u",
    start_at: start,
    end_at: end,
    kind: "btw",
    status,
    name: "",
    meet: "lot",
    topic: "",
  };
}

describe("scheduleView", () => {
  it("sorts lessons by start time, not status", () => {
    const rows = [
      lesson("taught", "2026-12-20T16:00:00.000Z", "2026-12-20T17:00:00.000Z", "taught"),
      lesson("later", "2026-12-20T18:00:00.000Z", "2026-12-20T19:00:00.000Z", "booked"),
      lesson("early", "2026-12-20T15:00:00.000Z", "2026-12-20T16:00:00.000Z", "booked"),
    ];
    expect(sortByStart(rows).map((row) => row.id)).toEqual(["early", "taught", "later"]);
  });

  it("keeps a blocked label from looking like a student name", () => {
    expect(blockReason("Blocked", "Blocked time")).toBe("");
    expect(blockReason("Blocked time", "Blocked time")).toBe("");
    expect(blockReason("Shop", "Blocked time")).toBe("Shop");
  });

  it("starts the week on Monday in the school zone", () => {
    const day = zoneDay("2026-12-20T18:00:00.000Z", zone);
    const start = weekStartDay(day, zone);
    expect(start).toEqual({ year: 2026, month: 12, day: 14 });
  });

  it("covers one school day for the day view", () => {
    const day = { year: 2026, month: 12, day: 20 };
    const { from, to } = rangeFor("day", day, zone);
    expect(to.getTime() - from.getTime()).toBe(86400000);
    expect(from.toISOString()).toBe("2026-12-20T06:00:00.000Z");
  });

  it("places overlapping lessons side by side and keeps start order", () => {
    const rows = [
      lesson("a", "2026-12-20T15:00:00.000Z", "2026-12-20T17:00:00.000Z"),
      lesson("b", "2026-12-20T16:00:00.000Z", "2026-12-20T17:00:00.000Z"),
    ];
    const placed = placeOverlaps(rows);
    expect(placed.map((row) => row.item.id)).toEqual(["a", "b"]);
    expect(new Set(placed.map((row) => row.col)).size).toBe(2);
    expect(placed.every((row) => row.cols === 2)).toBe(true);
    expect(lessonsOnDay(rows, { year: 2026, month: 12, day: 20 }, zone).map((row) => row.id)).toEqual(["a", "b"]);
  });
});
