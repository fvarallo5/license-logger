import { describe, expect, it } from "vitest";
import { instructorPayCsv } from "./payCsv";

describe("instructorPayCsv", () => {
  it("writes header, rows in plain dollars, and the server total", () => {
    const csv = instructorPayCsv(
      [
        { instructor_id: "u1", hours: 2.5, rate_cents: 3500, amount_cents: 8750 },
        { instructor_id: "u2", hours: 1, rate_cents: 4000, amount_cents: 4000 },
      ],
      { u1: "Jordan Hale", u2: "=Evil, Inc" },
      12750,
    );
    expect(csv.split("\r\n")).toEqual([
      "Instructor,Hours,Rate,Amount",
      "Jordan Hale,2.50,35.00,87.50",
      '"\'=Evil, Inc",1.00,40.00,40.00',
      "Total,,,127.50",
      "",
    ]);
  });
});
