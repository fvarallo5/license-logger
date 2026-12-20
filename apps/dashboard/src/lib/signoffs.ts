/** Sign-Offs queue helpers: filter chips and the one-call-per-drive bulk sign. */
import type { PendingDriveScope } from "./api";

export const SIGNOFF_FILTERS = ["school", "family", "all"] as const;
export type SignOffFilter = (typeof SIGNOFF_FILTERS)[number];

export function parseSignOffFilter(value: string | null): SignOffFilter {
  return value === "family" || value === "all" ? value : "school";
}

export function scopeForFilter(filter: SignOffFilter): PendingDriveScope {
  if (filter === "school") return { kind: "lesson" };
  if (filter === "family") return { kind: "practice" };
  return {};
}

export type BulkFailure = { id: string; message: string };
export type BulkResult = { signed: string[]; failed: BulkFailure[] };

/**
 * Signs drives one at a time, one RPC call each, so one bad drive never blocks the rest.
 * `onProgress` runs after each drive with how many are finished.
 */
export async function signMany(
  ids: readonly string[],
  signOne: (id: string) => Promise<unknown>,
  onProgress?: (done: number, total: number) => void,
): Promise<BulkResult> {
  const result: BulkResult = { signed: [], failed: [] };
  for (const id of ids) {
    try {
      await signOne(id);
      result.signed.push(id);
    } catch (e) {
      result.failed.push({ id, message: e instanceof Error ? e.message : String(e) });
    }
    onProgress?.(result.signed.length + result.failed.length, ids.length);
  }
  return result;
}
