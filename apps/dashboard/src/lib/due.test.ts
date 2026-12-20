import { describe, expect, it } from "vitest";
import { daysUntil, dueTone } from "./due";

const now = new Date("2026-12-20T03:00:00Z"); // still Dec 19 in New York

describe("due dates", () => {
  it("counts days in the school's time zone", () => {
    expect(daysUntil("2026-12-19", "America/New_York", now)).toBe(0);
    expect(daysUntil("2026-12-20", "UTC", now)).toBe(0);
    expect(daysUntil("2027-01-18", "America/New_York", now)).toBe(30);
    expect(daysUntil("2026-12-10", "America/New_York", now)).toBe(-9);
  });
  it("is red when past, amber within 30 days, green after", () => {
    expect(dueTone(-1)).toBe("bad");
    expect(dueTone(0)).toBe("warn");
    expect(dueTone(30)).toBe("warn");
    expect(dueTone(31)).toBe("ok");
  });
});
