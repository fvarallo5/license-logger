/**
 * Needs Attention rows from public.attention_items.
 * Newest first. A tie breaks on kind (the kind code, A to Z, same as the read), then id.
 * One route and one action per kind. The database already hides rows the caller cannot see.
 */
import { t, type StringKey } from "../l10n/t";

/** How many rows Today and the bell show before See all. */
export const ATTENTION_TODAY_LIMIT = 8;

/** How often the bell and the badge ask again. */
export const ATTENTION_REFRESH_MS = 60_000;

/** Drive rows for one student collapse once there are more than this many. */
export const ATTENTION_GROUP_AFTER = 3;

export const ATTENTION_KINDS = [
  "car_due",
  "drive_waiting_family",
  "drive_waiting_school",
  "invoice_overdue",
  "lesson_no_car",
  "lesson_unmarked",
  "request_new",
  "staff_license_expiring",
  "student_milestone",
] as const;

export type AttentionKind = (typeof ATTENTION_KINDS)[number];

export type AttentionSeverity = "high" | "medium";

export type AttentionItem = {
  /** `kind:entityId`. Unique in one list. */
  id: string;
  kind: AttentionKind;
  entity: string;
  entityId: string;
  args: Record<string, unknown>;
  /** ISO instant the problem started. */
  happenedAt: string;
  severity: AttentionSeverity;
};

export type AttentionRow = AttentionItem & {
  /** Drives folded into this row. 1 when the row is a single problem. */
  count: number;
  grouped: boolean;
};

export type AttentionCount = {
  kind: string;
  total: number;
};

const KIND_SET = new Set<string>(ATTENTION_KINDS);

export function isAttentionKind(value: string): value is AttentionKind {
  return KIND_SET.has(value);
}

function str(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === "string" ? value : "";
}

function num(args: Record<string, unknown>, key: string): number | null {
  const value = args[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Drop a kind this build does not know so a newer database cannot break the desk. */
export function attentionItemsFromRows(rows: readonly unknown[] | null | undefined): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const raw of rows ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const kind = String(row.kind ?? "");
    const entityId = String(row.entity_id ?? "");
    if (!isAttentionKind(kind) || !entityId) continue;
    const args = row.args && typeof row.args === "object" && !Array.isArray(row.args) ? (row.args as Record<string, unknown>) : {};
    items.push({
      id: `${kind}:${entityId}`,
      kind,
      entity: String(row.entity ?? ""),
      entityId,
      args,
      happenedAt: String(row.happened_at ?? ""),
      severity: row.severity === "high" ? "high" : "medium",
    });
  }
  return items;
}

function instantMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Newest first. Equal instants break on kind, then id. */
export function compareAttention(a: AttentionItem, b: AttentionItem): number {
  const at = instantMs(a.happenedAt);
  const bt = instantMs(b.happenedAt);
  if (at !== bt) return bt - at;
  if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
  if (a.entityId !== b.entityId) return a.entityId < b.entityId ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export function sortAttention(items: readonly AttentionItem[]): AttentionItem[] {
  return [...items].sort(compareAttention);
}

const GROUP_KINDS = new Set<AttentionKind>(["drive_waiting_school", "drive_waiting_family"]);

function studentKey(item: AttentionItem): string {
  return str(item.args, "student_id") || item.entityId;
}

/**
 * One row per problem, except lesson or practice drives for the same student
 * once that student has more than three. The group keeps the newest drive's time.
 */
export function presentAttention(items: readonly AttentionItem[]): AttentionRow[] {
  const sorted = sortAttention(items);
  const buckets = new Map<string, AttentionItem[]>();
  for (const item of sorted) {
    if (!GROUP_KINDS.has(item.kind)) continue;
    const key = `${item.kind}:${studentKey(item)}`;
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const emitted = new Set<string>();
  const rows: AttentionRow[] = [];
  for (const item of sorted) {
    if (!GROUP_KINDS.has(item.kind)) {
      rows.push({ ...item, count: 1, grouped: false });
      continue;
    }
    const key = `${item.kind}:${studentKey(item)}`;
    const bucket = buckets.get(key) ?? [item];
    if (bucket.length > ATTENTION_GROUP_AFTER) {
      if (emitted.has(key)) continue;
      emitted.add(key);
      rows.push({ ...bucket[0], count: bucket.length, grouped: true });
    } else {
      rows.push({ ...item, count: 1, grouped: false });
    }
  }
  return rows;
}

export function capAttention(
  rows: readonly AttentionRow[],
  limit: number = ATTENTION_TODAY_LIMIT,
): { shown: AttentionRow[]; hidden: number } {
  const shown = rows.slice(0, Math.max(0, limit));
  return { shown, hidden: Math.max(0, rows.length - shown.length) };
}

export function countOf(counts: readonly AttentionCount[], kind: AttentionKind): number {
  const row = counts.find((item) => item.kind === kind);
  return row && Number.isInteger(row.total) ? row.total : 0;
}

/** Uncapped problem count. The bell, the subtitle, and the list share this. */
export function attentionTotal(counts: readonly AttentionCount[]): number {
  let total = 0;
  for (const row of counts) {
    if (Number.isInteger(row.total) && row.total > 0) total += row.total;
  }
  return total;
}

/** Sign-Offs badge and the Waiting on School card. Same read as the bell. */
export function signOffCount(counts: readonly AttentionCount[]): number {
  return countOf(counts, "drive_waiting_school");
}

export const attentionActions = ["sign", "review", "mark", "assign", "update", "open", "openStudent"] as const;

export type AttentionAction = (typeof attentionActions)[number];

const actionByKind = {
  car_due: "update",
  drive_waiting_family: "open",
  drive_waiting_school: "sign",
  invoice_overdue: "open",
  lesson_no_car: "assign",
  lesson_unmarked: "mark",
  request_new: "review",
  staff_license_expiring: "update",
  student_milestone: "openStudent",
} as const satisfies Record<AttentionKind, AttentionAction>;

export function attentionAction(kind: AttentionKind): AttentionAction {
  return actionByKind[kind];
}

export const attentionActionKey = {
  sign: "attention.action.sign",
  review: "attention.action.review",
  mark: "attention.action.mark",
  assign: "attention.action.assign",
  update: "attention.action.update",
  open: "attention.action.open",
  openStudent: "attention.action.openStudent",
} as const satisfies Record<AttentionAction, StringKey>;

/** Sentence for one problem. Grouped drive rows use the many-key. */
export const attentionLabelKey = {
  car_due: "attention.label.carDue",
  drive_waiting_family: "attention.label.driveWaitingFamily",
  drive_waiting_school: "attention.label.driveWaitingSchool",
  invoice_overdue: "attention.label.invoiceOverdue",
  lesson_no_car: "attention.label.lessonNoCar",
  lesson_unmarked: "attention.label.lessonUnmarked",
  request_new: "attention.label.requestNew",
  staff_license_expiring: "attention.label.staffLicense",
  student_milestone: "attention.label.studentMilestone",
} as const satisfies Record<AttentionKind, StringKey>;

export function attentionPerson(args: Record<string, unknown>): string {
  const full = str(args, "full_name") || str(args, "name");
  if (full) return full;
  const name = [str(args, "first_name"), str(args, "last_name")].filter(Boolean).join(" ");
  return name || t("attention.label.someone");
}

function milestoneLeft(args: Record<string, unknown>): string {
  const requirements = Array.isArray(args.requirements) ? args.requirements : [];
  let minutes: number | null = null;
  for (const raw of requirements) {
    if (!raw || typeof raw !== "object") continue;
    const remaining = num(raw as Record<string, unknown>, "remaining_minutes");
    if (remaining == null) continue;
    if (minutes == null || remaining < minutes) minutes = remaining;
  }
  if (minutes == null) return t("attention.left.soon");
  if (minutes > 0 && minutes % 60 === 0) return t("attention.left.hours", { count: minutes / 60 });
  return t("attention.left.minutes", { count: minutes });
}

export function attentionText(row: AttentionRow): string {
  const name = attentionPerson(row.args);
  if (row.grouped && row.kind === "drive_waiting_school") {
    return t("attention.label.driveWaitingSchoolMany", { count: row.count, name });
  }
  if (row.grouped && row.kind === "drive_waiting_family") {
    return t("attention.label.driveWaitingFamilyMany", { count: row.count, name });
  }
  switch (row.kind) {
    case "car_due":
      return t(attentionLabelKey.car_due, { name });
    case "drive_waiting_family":
      return t(attentionLabelKey.drive_waiting_family, { name });
    case "drive_waiting_school":
      return t(attentionLabelKey.drive_waiting_school, { name });
    case "invoice_overdue":
      return t(attentionLabelKey.invoice_overdue, { name, number: str(row.args, "doc_number") || t("attention.label.invoice") });
    case "lesson_no_car":
      return t(attentionLabelKey.lesson_no_car, { name });
    case "lesson_unmarked":
      return t(attentionLabelKey.lesson_unmarked, { name });
    case "request_new":
      return t(attentionLabelKey.request_new, { name });
    case "staff_license_expiring": {
      const days = num(row.args, "days_left");
      if (days != null && days < 0) return t("attention.label.staffLicensePast", { name });
      return t(attentionLabelKey.staff_license_expiring, { name, days: days ?? 0 });
    }
    case "student_milestone":
      return t(attentionLabelKey.student_milestone, { name, left: milestoneLeft(row.args) });
  }
}

/** Where the row's one button goes. */
export function attentionRoute(item: AttentionItem): string {
  const id = encodeURIComponent(item.entityId);
  switch (item.kind) {
    case "drive_waiting_school":
    case "drive_waiting_family":
      return `/sign-offs?drive=${id}`;
    case "request_new":
      return `/schedule?tab=requests&request=${id}`;
    case "lesson_unmarked":
    case "lesson_no_car":
      return `/?panel=lesson&lesson=${id}`;
    case "staff_license_expiring":
      return `/school/staff?member=${id}`;
    case "car_due":
      return `/school/fleet?car=${id}`;
    case "invoice_overdue":
      return `/money/invoices?invoice=${id}`;
    case "student_milestone":
      return `/students/${id}`;
  }
}

export function attentionRowRoute(row: AttentionRow): string {
  if (row.grouped && (row.kind === "drive_waiting_school" || row.kind === "drive_waiting_family")) {
    const student = str(row.args, "student_id");
    if (student) return `/sign-offs?student=${encodeURIComponent(student)}`;
  }
  return attentionRoute(row);
}

export function attentionWhen(
  happenedAt: string,
  now: Date,
): { key: "attention.time.now" | "attention.time.minutes" | "attention.time.hours" | "attention.time.days"; count: number } {
  const ms = now.getTime() - instantMs(happenedAt);
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) return { key: "attention.time.now", count: 0 };
  if (minutes < 60) return { key: "attention.time.minutes", count: minutes };
  const hours = Math.round(minutes / 60);
  if (hours < 48) return { key: "attention.time.hours", count: hours };
  return { key: "attention.time.days", count: Math.max(1, Math.round(hours / 24)) };
}
