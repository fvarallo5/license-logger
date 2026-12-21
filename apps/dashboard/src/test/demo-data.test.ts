import { afterEach, describe, expect, it, vi } from "vitest";
import { dayBounds } from "../lib/time";

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
});

describe("Demo lessons", () => {
  it("land on the school's today when UTC is already tomorrow", async () => {
    // 00:30 UTC Monday is 18:30 Sunday in Chicago: the window that broke the Schedule tests on CI.
    vi.useFakeTimers({ now: new Date("2026-12-21T00:30:00Z"), toFake: ["Date"] });
    vi.resetModules();
    const { demo } = await import("../demo/data");
    const zone = String(demo.tables.schools[0]?.timezone);
    const { start, end } = dayBounds(new Date(), zone);
    const todays = demo.lessons.filter((l) => {
      const at = new Date(String(l.start_at)).getTime();
      return at >= start.getTime() && at < end.getTime();
    });
    expect(todays.map((l) => l.id)).toContain("l-0");
    expect(new Date(String(todays.find((l) => l.id === "l-0")?.start_at)).toISOString()).toBe("2026-12-20T15:00:00.000Z");
  });
});
