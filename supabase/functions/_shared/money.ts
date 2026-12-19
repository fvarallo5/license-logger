// QuickBooks speaks dollars. The database speaks whole cents.
// Convert only at this edge: cents / 100 on the way out, Math.round(amount * 100) on the way in.

const MONEY_KEYS = new Set(["TotalAmt", "Balance", "UnitPrice", "Amount", "TotalTax"]);

/** Whole cents from a QuickBooks dollar amount. */
export function dollarsToCents(amount: number): number {
  if (!Number.isFinite(amount)) throw new Error("amount is not a finite number");
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents)) throw new Error("amount is too large");
  return cents;
}

/** Dollars for a QuickBooks field. `cents` must already be a whole number. */
export function centsToDollars(cents: number): number {
  if (!Number.isInteger(cents) || !Number.isSafeInteger(cents)) {
    throw new Error("cents must be a whole number");
  }
  return cents / 100;
}

function dollarAmount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

/**
 * Walk a QuickBooks payload and turn known money fields into whole cents.
 * Quantity and other non-money numbers stay as they are.
 */
export function qboDollarsToCents(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => qboDollarsToCents(item));
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const dollars = MONEY_KEYS.has(key) ? dollarAmount(child) : undefined;
    out[key] = dollars === undefined ? qboDollarsToCents(child) : dollarsToCents(dollars);
  }
  return out;
}

/** Read a whole-cent field off a sync payload. */
export function wholeCents(value: unknown, label: string): number {
  const cents = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(cents) || !Number.isSafeInteger(cents)) {
    throw new Error(`${label} is not whole cents`);
  }
  return cents;
}
