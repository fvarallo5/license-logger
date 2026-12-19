import { describe, expect, it } from "vitest";
import { dayBounds, formatDate, formatDateTime, formatRange, formatTime } from "./time";

const noonUtc = "2026-01-15T18:00:00.000Z";

describe("time in the school zone", () => {
  it("shows Chicago and New York an hour apart in winter", () => {
    expect(formatTime(noonUtc, "America/Chicago")).toBe("12:00 PM");
    expect(formatTime(noonUtc, "America/New_York")).toBe("1:00 PM");
    expect(formatDate(noonUtc, "America/Chicago")).toBe("Jan 15, 2026");
    expect(formatDateTime(noonUtc, "America/New_York")).toBe("Jan 15, 1:00 PM");
  });

  it("keeps a date-only string on that calendar day", () => {
    expect(formatDate("2026-06-15", "America/Chicago")).toBe("Jun 15, 2026");
    expect(formatDate("2026-06-15", "America/New_York")).toBe("Jun 15, 2026");
  });

  it("formats a range on one day and across days", () => {
    expect(formatRange("2026-01-15T15:00:00.000Z", "2026-01-15T16:30:00.000Z", "America/Chicago")).toBe("Jan 15, 9:00 AM – 10:30 AM");
    expect(formatRange("2026-01-15T15:00:00.000Z", "2026-01-16T15:00:00.000Z", "America/Chicago")).toBe(
      "Jan 15, 9:00 AM – Jan 16, 9:00 AM",
    );
  });

  it("crosses the Chicago spring-forward and fall-back boundaries", () => {
    expect(formatTime("2026-03-08T07:30:00.000Z", "America/Chicago")).toBe("1:30 AM");
    expect(formatTime("2026-03-08T08:30:00.000Z", "America/Chicago")).toBe("3:30 AM");
    const spring = dayBounds("2026-03-08", "America/Chicago");
    expect(spring.start.toISOString()).toBe("2026-03-08T06:00:00.000Z");
    expect(spring.end.toISOString()).toBe("2026-03-09T05:00:00.000Z");
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * 60 * 60 * 1000);

    expect(formatTime("2026-11-01T05:30:00.000Z", "America/Chicago")).toBe("12:30 AM");
    expect(formatTime("2026-11-01T06:30:00.000Z", "America/Chicago")).toBe("1:30 AM");
    expect(formatTime("2026-11-01T07:30:00.000Z", "America/Chicago")).toBe("1:30 AM");
    expect(formatTime("2026-11-01T08:30:00.000Z", "America/Chicago")).toBe("2:30 AM");
    const fall = dayBounds("2026-11-01", "America/Chicago");
    expect(fall.start.toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(fall.end.toISOString()).toBe("2026-11-02T06:00:00.000Z");
    expect(fall.end.getTime() - fall.start.getTime()).toBe(25 * 60 * 60 * 1000);
  });

  it("bounds a New York day on the spring-forward date", () => {
    const day = dayBounds("2026-03-08", "America/New_York");
    expect(day.start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(day.end.toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });
});
