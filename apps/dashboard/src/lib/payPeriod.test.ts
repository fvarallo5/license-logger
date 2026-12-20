import { describe, expect, it } from "vitest";
import { periodFor } from "./payPeriod";

describe("periodFor", () => {
  // Wednesday 2026-12-16 in Chicago
  const now = new Date("2026-12-16T18:00:00Z");
  it("runs weeks Monday to Sunday", () => {
    expect(periodFor("thisWeek", now, "America/Chicago")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(periodFor("lastWeek", now, "America/Chicago")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
  });
  it("covers the whole calendar month", () => {
    expect(periodFor("thisMonth", now, "America/Chicago")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodFor("thisMonth", new Date("2026-02-10T12:00:00Z"), "UTC")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("uses the school's date, not UTC", () => {
    // 2027-01-01 03:00 UTC is still Dec 31 in Chicago
    expect(periodFor("thisMonth", new Date("2027-01-01T03:00:00Z"), "America/Chicago")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});
