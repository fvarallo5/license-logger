import { t } from "../l10n/t";

/** Whole cents. Every money screen reads and shows these. */

function groupDigits(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** `$1,234.50`. Negative cents keep a leading minus. */
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(t("money.error.wholeNumber"));
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${groupDigits(dollars)}.${String(rem).padStart(2, "0")}`;
}

/** Cents to plain dollars for an input box or a CSV: `42655` becomes `426.55`. No `$`, no commas. */
export function centsToDollarInput(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(t("money.error.wholeNumber"));
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Sum of whole cents. Rejects floats so money never drifts. */
export function sumCents(list: readonly number[]): number {
  let total = 0;
  for (const cents of list) {
    if (!Number.isInteger(cents)) throw new Error(t("money.error.wholeNumber"));
    total += cents;
  }
  if (!Number.isSafeInteger(total)) throw new Error(t("money.error.tooLarge"));
  return total;
}

/**
 * `12`, `12.5`, `12.50`, `$1,200.00` → cents.
 * More than two decimal places and any negative amount are rejected.
 */
export function parseDollarsToCents(text: string): number {
  const trimmed = text.trim().replace(/^\$/, "").replace(/,/g, "");
  if (trimmed.startsWith("-")) throw new Error(t("money.error.negative"));
  if (!/^\d+(\.\d+)?$/.test(trimmed)) throw new Error(t("money.error.dollarAmount"));
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > 2) throw new Error(t("money.error.twoDecimal"));
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error(t("money.error.tooLarge"));
  return cents;
}
