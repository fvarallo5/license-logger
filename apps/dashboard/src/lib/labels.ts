import type { Database } from "./database.types";
import { t } from "../l10n/t";
import type { Role } from "./types";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

/** Sentence-case labels for codes. The same code can mean different things, so each column has its own map. */

export const lessonKindLabels = {
  btw: "Behind the wheel",
  observation: "Observation",
  road_test: "Road test",
  other: "Other lesson",
  blocked: "Blocked time",
} as const;

export const driveKindLabels = {
  practice: "Practice drive",
  lesson: "Lesson drive",
} as const;

export const contactKindLabels = {
  guardian: "Guardian",
  self: "Student",
  other: "Other",
} as const;

export const exportKindLabels = {
  hours_pdf: "Hours PDF",
  hours_csv: "Hours CSV",
  drive_pdf: "Drive PDF",
} as const;

export const notificationKindLabels = {
  drive_pending: "Drive waiting",
  family_invite: "Family invite",
  family_linked: "Family linked",
  student_join: "Student join",
  school_link: "School link",
} as const;

export const meetLabels = {
  lot: "Meet at lot",
  pickup: "Pickup",
} as const;

export const lessonStatusLabels = {
  booked: "Booked",
  in_lesson: "In lesson",
  taught: "Taught",
  no_show: "No-show",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  confirmed: "Confirmed",
  requested: "Requested",
} as const;

export const requestStatusLabels = {
  pending: "Requested",
  accepted: "Accepted",
  declined: "Declined",
  cancelled: "Cancelled",
  requested: "Requested",
} as const;

export const driveStatusLabels = {
  in_progress: "Driving now",
  pending: "Waiting",
  signed: "Signed",
  rejected: "Rejected",
  voided: "Voided",
} as const;

export const invoiceStatusLabels = {
  draft: "Draft",
  open: "Open",
  partially_paid: "Partly paid",
  paid: "Paid",
  void: "Void",
} as const;

export const payRunStatusLabels = {
  draft: "Draft",
  approved: "Approved",
  paid: "Paid",
  void: "Void",
} as const;

export const roleLabels = {
  owner: "Owner",
  admin: "Admin",
  front_desk: "Front desk",
  instructor: "Instructor",
} as const satisfies Record<Role, string>;

export const signMethodLabels = {
  on_device: "On student's phone",
  family_account: "Family account",
  instructor: "Instructor",
} as const;

export const whoStartsLabels = {
  instructor: "The instructor",
  student: "The student",
  either: "Either one",
} as const;

export const packageStatusLabels = {
  active: "Active",
  exhausted: "Used up",
  expired: "Expired",
  void: "Void",
} as const;

export const familyLinkStatusLabels = {
  active: "Active",
  revoked: "Revoked",
} as const;

export const exportStatusLabels = {
  ready: "Ready",
  failed: "Failed",
  expired: "Expired",
} as const;

export const notificationStatusLabels = {
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  dead: "Stopped",
  skipped: "Skipped",
} as const;

export const ruleStatusLabels = {
  verified: "Verified",
  partially_verified: "Partly verified",
  unconfirmed: "Unconfirmed",
  active: "Active",
} as const;

export const qboConnectionStatusLabels = {
  connected: "Connected",
  needs_reauth: "Needs sign-in",
  disconnected: "Disconnected",
  active: "Connected",
} as const;

export const qboJobStatusLabels = {
  queued: "Queued",
  running: "Running",
  done: "Done",
  failed: "Failed",
  dead: "Stopped",
} as const;

export const seatLabels = {
  active: "Active",
  waitlist: "Waitlist",
  graduated: "Graduated",
  inactive: "Inactive",
} as const;

export const LABEL_GROUPS = {
  lessonKind: lessonKindLabels,
  driveKind: driveKindLabels,
  contactKind: contactKindLabels,
  exportKind: exportKindLabels,
  notificationKind: notificationKindLabels,
  meet: meetLabels,
  lessonStatus: lessonStatusLabels,
  requestStatus: requestStatusLabels,
  driveStatus: driveStatusLabels,
  invoiceStatus: invoiceStatusLabels,
  payRunStatus: payRunStatusLabels,
  role: roleLabels,
  signMethod: signMethodLabels,
  whoStarts: whoStartsLabels,
  packageStatus: packageStatusLabels,
  familyLinkStatus: familyLinkStatusLabels,
  exportStatus: exportStatusLabels,
  notificationStatus: notificationStatusLabels,
  ruleStatus: ruleStatusLabels,
  qboConnectionStatus: qboConnectionStatusLabels,
  qboJobStatus: qboJobStatusLabels,
  seat: seatLabels,
} as const;

export type LabelGroup = keyof typeof LABEL_GROUPS;

/** Every code that has a label in at least one map. The coverage test reads this. */
export function knownCodes(): ReadonlySet<string> {
  const codes = new Set<string>();
  for (const map of Object.values(LABEL_GROUPS)) {
    for (const code of Object.keys(map)) codes.add(code);
  }
  return codes;
}

export function label(group: LabelGroup, code: string | null | undefined): string {
  if (!code) return t("kit.status.unknown");
  const map = LABEL_GROUPS[group] as Readonly<Record<string, string>>;
  return map[code] ?? t("kit.status.unknown");
}

/** Column types from `database.types.ts`. Generated checks are still `string`; the maps pin the words. */
export function driveStatusLabel(status: Row<"drives">["status"]): string {
  return label("driveStatus", status);
}
export function driveKindLabel(kind: Row<"drives">["kind"]): string {
  return label("driveKind", kind);
}
export function lessonStatusLabel(status: Row<"lessons">["status"]): string {
  return label("lessonStatus", status);
}
export function lessonKindLabel(kind: Row<"lessons">["kind"]): string {
  return label("lessonKind", kind);
}
export function meetLabel(meet: Row<"lessons">["meet"]): string {
  return label("meet", meet);
}
export function invoiceStatusLabel(status: Row<"invoices">["status"]): string {
  return label("invoiceStatus", status);
}
export function requestStatusLabel(status: Row<"reservations">["status"] | Row<"school_link_requests">["status"]): string {
  return label("requestStatus", status);
}
export function roleText(role: Row<"school_members">["role"]): string {
  return label("role", role);
}

export const roleLabel: Record<Role, string> = roleLabels;
