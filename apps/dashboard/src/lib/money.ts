/** Whole cents. Pages keep showing dollars until the money screens switch over. */

function groupDigits(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** `$1,234.50`. Negative cents keep a leading minus. */
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error("Cents must be a whole number.");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${groupDigits(dollars)}.${String(rem).padStart(2, "0")}`;
}

/** Sum of whole cents. Rejects floats so money never drifts. */
export function sumCents(list: readonly number[]): number {
  let total = 0;
  for (const cents of list) {
    if (!Number.isInteger(cents)) throw new Error("Cents must be a whole number.");
    total += cents;
  }
  if (!Number.isSafeInteger(total)) throw new Error("Amount is too large.");
  return total;
}

/**
 * `12`, `12.5`, `12.50`, `$1,200.00` → cents.
 * More than two decimal places and any negative amount are rejected.
 */
export function parseDollarsToCents(text: string): number {
  const trimmed = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (trimmed.startsWith("-")) throw new Error("Amount can't be negative.");
  if (!/^\d+(\.\d+)?$/.test(trimmed)) throw new Error("Enter a dollar amount.");
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > 2) throw new Error("Use at most two decimal places.");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error("Amount is too large.");
  return cents;
}
