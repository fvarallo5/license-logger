import type { StudentProgressRow } from "./types";

export const ROSTER_PAGE_SIZE = 25;

export type RosterStatus = "active" | "ready" | "graduated";
export const ROSTER_STATUSES: readonly RosterStatus[] = ["active", "ready", "graduated"];

export type RosterFilters = {
  q: string;
  instructor: string;
  status: RosterStatus | "";
  waiting: boolean;
  /** 1-based, as shown in the URL. */
  page: number;
};

/** Graduated seats stay graduated. Otherwise "ready" means both practice and night goals are met. */
export function rosterStatus(row: StudentProgressRow): RosterStatus {
  if (row.seat === "graduated") return "graduated";
  const practiceMet = Number(row.hour_goal) > 0 && Number(row.practice_hours) >= Number(row.hour_goal);
  const nightMet = Number(row.night_goal) <= 0 || Number(row.night_hours) >= Number(row.night_goal);
  return practiceMet && nightMet ? "ready" : "active";
}

export function readRosterFilters(params: URLSearchParams): RosterFilters {
  const status = params.get("status");
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return {
    q: params.get("q") ?? "",
    instructor: params.get("instructor") ?? "",
    status: ROSTER_STATUSES.includes(status as RosterStatus) ? (status as RosterStatus) : "",
    waiting: params.get("waiting") === "1",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Writes filters back, leaving other params (like `tab`) alone and omitting defaults. Any filter change returns to page 1. */
export function writeRosterFilters(params: URLSearchParams, patch: Partial<RosterFilters>): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
  if ("q" in patch) set("q", patch.q ?? "");
  if ("instructor" in patch) set("instructor", patch.instructor ?? "");
  if ("status" in patch) set("status", patch.status ?? "");
  if ("waiting" in patch) set("waiting", patch.waiting ? "1" : "");
  next.delete("page");
  if (patch.page != null) set("page", patch.page > 1 ? String(patch.page) : "");
  return next;
}

export function filterRoster(rows: readonly StudentProgressRow[], f: RosterFilters): StudentProgressRow[] {
  const needle = f.q.trim().toLowerCase();
  return rows.filter((row) => {
    if (needle && !`${row.first_name} ${row.last_name}`.toLowerCase().includes(needle)) return false;
    if (f.instructor && row.instructor_id !== f.instructor) return false;
    if (f.status && rosterStatus(row) !== f.status) return false;
    if (f.waiting && Number(row.pending_drives) <= 0) return false;
    return true;
  });
}

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / ROSTER_PAGE_SIZE));
}
