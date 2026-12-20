import { describe, expect, it } from "vitest";
import { centsToDollarInput, formatCents, parseDollarsToCents, sumCents } from "./money";

describe("money", () => {
  it("formats whole cents", () => {
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(1050)).toBe("$10.50");
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(-5)).toBe("-$0.05");
  });

  it("sums cents and rejects floats", () => {
    expect(sumCents([100, 250, 1])).toBe(351);
    expect(sumCents([])).toBe(0);
    expect(() => sumCents([1.5])).toThrow(/whole number/);
  });

  it("parses dollars and rejects extra decimals and negatives", () => {
    expect(parseDollarsToCents("12")).toBe(1200);
    expect(parseDollarsToCents("12.5")).toBe(1250);
    expect(parseDollarsToCents("12.50")).toBe(1250);
    expect(parseDollarsToCents("$1,200.00")).toBe(120000);
    expect(parseDollarsToCents("0.01")).toBe(1);
    expect(() => parseDollarsToCents("12.505")).toThrow(/two decimal/);
    expect(() => parseDollarsToCents("-1")).toThrow(/negative/);
    expect(() => parseDollarsToCents("12.5.1")).toThrow(/dollar amount/);
    expect(() => parseDollarsToCents("")).toThrow(/dollar amount/);
  });

  it("shows cents as plain dollars for an input box", () => {
    expect(centsToDollarInput(42655)).toBe("426.55");
    expect(centsToDollarInput(5)).toBe("0.05");
    expect(centsToDollarInput(120000)).toBe("1200.00");
    expect(parseDollarsToCents(centsToDollarInput(12345))).toBe(12345);
  });
});
