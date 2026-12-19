import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { centsToDollars, dollarsToCents, qboDollarsToCents, wholeCents } from "./money.ts";

Deno.test("dollarsToCents rounds 0.1 + 0.2 to 30 cents", () => {
  assertEquals(0.1 + 0.2, 0.30000000000000004);
  assertEquals(dollarsToCents(0.1 + 0.2), 30);
  assertEquals(centsToDollars(30), 0.3);
});

Deno.test("dollarsToCents rounds 19.99 to 1999 cents", () => {
  assertEquals(19.99 * 100, 1998.9999999999998);
  assertEquals(dollarsToCents(19.99), 1999);
  assertEquals(centsToDollars(1999), 19.99);
});

Deno.test("dollarsToCents rounds 1234567.89 to 123456789 cents", () => {
  assertEquals(1234567.89 * 100, 123456788.99999999);
  assertEquals(dollarsToCents(1234567.89), 123456789);
  assertEquals(centsToDollars(123456789), 1234567.89);
});

Deno.test("qboDollarsToCents converts money fields and leaves quantity alone", () => {
  const converted = qboDollarsToCents({
    TotalAmt: 19.99,
    Balance: 0.1 + 0.2,
    TxnTaxDetail: { TotalTax: "1.50" },
    Line: [{ Amount: 1234567.89, SalesItemLineDetail: { Qty: 1.5, UnitPrice: 19.99 } }],
  }) as {
    TotalAmt: number;
    Balance: number;
    TxnTaxDetail: { TotalTax: number };
    Line: { Amount: number; SalesItemLineDetail: { Qty: number; UnitPrice: number } }[];
  };
  assertEquals(converted.TotalAmt, 1999);
  assertEquals(converted.Balance, 30);
  assertEquals(converted.TxnTaxDetail.TotalTax, 150);
  assertEquals(converted.Line[0].Amount, 123456789);
  assertEquals(converted.Line[0].SalesItemLineDetail.UnitPrice, 1999);
  assertEquals(converted.Line[0].SalesItemLineDetail.Qty, 1.5);
});

Deno.test("wholeCents rejects a fractional payload", () => {
  assertEquals(wholeCents(1999, "amount_cents"), 1999);
  assertThrows(() => wholeCents(19.99, "amount_cents"), Error, "whole cents");
});
