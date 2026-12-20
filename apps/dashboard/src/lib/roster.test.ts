import { describe, expect, it } from "vitest";
import { filterRoster, pageCount, readRosterFilters, rosterStatus, writeRosterFilters } from "./roster";
import type { StudentProgressRow } from "./types";

function row(patch: Partial<StudentProgressRow>): StudentProgressRow {
  return {
    student_id: "s-1",
    first_name: "Ava",
    last_name: "Stone",
    seat: "active",
    instructor_id: "u-2",
    practice_hours: 10,
    night_hours: 2,
    school_hours: 3,
    hour_goal: 30,
    night_goal: 10,
    pending_drives: 0,
    last_drive_at: null,
    ...patch,
  };
}

describe("rosterStatus", () => {
  it("is active until both goals are met", () => {
    expect(rosterStatus(row({}))).toBe("active");
    expect(rosterStatus(row({ practice_hours: 30, night_hours: 2 }))).toBe("active");
  });
  it("is ready for test when practice and night goals are met", () => {
    expect(rosterStatus(row({ practice_hours: 30, night_hours: 10 }))).toBe("ready");
  });
  it("keeps a graduated seat graduated", () => {
    expect(rosterStatus(row({ seat: "graduated", practice_hours: 30, night_hours: 10 }))).toBe("graduated");
  });
});

describe("filterRoster", () => {
  const rows = [
    row({ student_id: "a", first_name: "Ava", last_name: "Stone", pending_drives: 2 }),
    row({ student_id: "b", first_name: "Ben", last_name: "Ortiz", instructor_id: "u-3" }),
    row({ student_id: "c", first_name: "Cy", last_name: "Lee", seat: "graduated" }),
  ];
  const none = { q: "", instructor: "", status: "" as const, waiting: false, page: 1 };
  it("searches the full name, ignoring case", () => {
    expect(filterRoster(rows, { ...none, q: "ortiz" }).map((r) => r.student_id)).toEqual(["b"]);
    expect(filterRoster(rows, { ...none, q: "ava s" }).map((r) => r.student_id)).toEqual(["a"]);
  });
  it("filters by instructor, status and drives waiting", () => {
    expect(filterRoster(rows, { ...none, instructor: "u-3" }).map((r) => r.student_id)).toEqual(["b"]);
    expect(filterRoster(rows, { ...none, status: "graduated" }).map((r) => r.student_id)).toEqual(["c"]);
    expect(filterRoster(rows, { ...none, waiting: true }).map((r) => r.student_id)).toEqual(["a"]);
  });
});

describe("roster URL params", () => {
  it("reads and ignores bad values", () => {
    const f = readRosterFilters(new URLSearchParams("q=ava&status=bogus&waiting=1&page=0&instructor=u-2"));
    expect(f).toEqual({ q: "ava", instructor: "u-2", status: "", waiting: true, page: 1 });
  });
  it("round-trips, keeps other params and drops defaults", () => {
    const start = new URLSearchParams("tab=requests&page=3");
    const next = writeRosterFilters(start, { q: "ava", waiting: true });
    expect(next.get("tab")).toBe("requests");
    expect(next.get("q")).toBe("ava");
    expect(next.get("waiting")).toBe("1");
    expect(next.has("page")).toBe(false);
    const cleared = writeRosterFilters(next, { q: "", waiting: false });
    expect(cleared.toString()).toBe("tab=requests");
  });
  it("sets the page only when it is past the first", () => {
    expect(writeRosterFilters(new URLSearchParams(), { page: 2 }).get("page")).toBe("2");
    expect(writeRosterFilters(new URLSearchParams("page=2"), { page: 1 }).has("page")).toBe(false);
  });
});

describe("pageCount", () => {
  it("is at least one page", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(25)).toBe(1);
    expect(pageCount(26)).toBe(2);
  });
});
