import type { Database } from "./database.types";
import { t } from "../l10n/t";
import type { Role } from "./types";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

/** Sentence-case labels for codes. The same code can mean different things, so each column has its own map. */

export const lessonKindLabels = {
  btw: t("label.lessonKind.btw"),
  observation: t("label.lessonKind.observation"),
  road_test: t("label.lessonKind.road_test"),
  other: t("label.lessonKind.other"),
  blocked: t("label.lessonKind.blocked"),
} as const;

export const driveKindLabels = {
  practice: t("label.driveKind.practice"),
  lesson: t("label.driveKind.lesson"),
} as const;

export const contactKindLabels = {
  guardian: t("label.contactKind.guardian"),
  self: t("label.contactKind.self"),
  other: t("label.contactKind.other"),
} as const;

export const exportKindLabels = {
  hours_pdf: t("label.exportKind.hours_pdf"),
  hours_csv: t("label.exportKind.hours_csv"),
  drive_pdf: t("label.exportKind.drive_pdf"),
} as const;

export const notificationKindLabels = {
  drive_pending: t("label.notificationKind.drive_pending"),
  drive_rejected: t("label.notificationKind.drive_rejected"),
  drive_signed: t("label.notificationKind.drive_signed"),
  family_invite: t("label.notificationKind.family_invite"),
  family_linked: t("label.notificationKind.family_linked"),
  student_join: t("label.notificationKind.student_join"),
  school_link: t("label.notificationKind.school_link"),
} as const;

export const meetLabels = {
  lot: t("label.meet.lot"),
  pickup: t("label.meet.pickup"),
} as const;

export const lessonStatusLabels = {
  booked: t("label.lessonStatus.booked"),
  in_lesson: t("label.lessonStatus.in_lesson"),
  taught: t("label.lessonStatus.taught"),
  no_show: t("label.lessonStatus.no_show"),
  cancelled: t("label.lessonStatus.cancelled"),
  canceled: t("label.lessonStatus.canceled"),
  confirmed: t("label.lessonStatus.confirmed"),
  requested: t("label.lessonStatus.requested"),
} as const;

export const requestStatusLabels = {
  pending: t("label.requestStatus.pending"),
  accepted: t("label.requestStatus.accepted"),
  declined: t("label.requestStatus.declined"),
  cancelled: t("label.requestStatus.cancelled"),
  requested: t("label.requestStatus.requested"),
} as const;

export const driveStatusLabels = {
  in_progress: t("label.driveStatus.in_progress"),
  pending: t("label.driveStatus.pending"),
  signed: t("label.driveStatus.signed"),
  rejected: t("label.driveStatus.rejected"),
  voided: t("label.driveStatus.voided"),
} as const;

export const invoiceStatusLabels = {
  draft: t("label.invoiceStatus.draft"),
  open: t("label.invoiceStatus.open"),
  partially_paid: t("label.invoiceStatus.partially_paid"),
  paid: t("label.invoiceStatus.paid"),
  void: t("label.invoiceStatus.void"),
} as const;

export const payRunStatusLabels = {
  draft: t("label.payRunStatus.draft"),
  approved: t("label.payRunStatus.approved"),
  paid: t("label.payRunStatus.paid"),
  void: t("label.payRunStatus.void"),
} as const;

export const roleLabels = {
  owner: t("label.role.owner"),
  admin: t("label.role.admin"),
  front_desk: t("label.role.front_desk"),
  instructor: t("label.role.instructor"),
} as const satisfies Record<Role, string>;

export const signMethodLabels = {
  on_device: t("label.signMethod.on_device"),
  family_account: t("label.signMethod.family_account"),
  instructor: t("label.signMethod.instructor"),
} as const;

/** US zones first, in the order the Settings select shows them. */
export const timeZoneLabels = {
  "America/New_York": t("settings.zone.eastern"),
  "America/Chicago": t("settings.zone.central"),
  "America/Denver": t("settings.zone.mountain"),
  "America/Phoenix": t("settings.zone.arizona"),
  "America/Los_Angeles": t("settings.zone.pacific"),
  "America/Anchorage": t("settings.zone.alaska"),
  "Pacific/Honolulu": t("settings.zone.hawaii"),
} as const;

export const whoStartsLabels = {
  instructor: t("label.whoStarts.instructor"),
  student: t("label.whoStarts.student"),
  either: t("label.whoStarts.either"),
} as const;

export const packageStatusLabels = {
  active: t("label.packageStatus.active"),
  exhausted: t("label.packageStatus.exhausted"),
  expired: t("label.packageStatus.expired"),
  void: t("label.packageStatus.void"),
} as const;

export const familyLinkStatusLabels = {
  active: t("label.familyLinkStatus.active"),
  revoked: t("label.familyLinkStatus.revoked"),
} as const;

export const exportStatusLabels = {
  ready: t("label.exportStatus.ready"),
  failed: t("label.exportStatus.failed"),
  expired: t("label.exportStatus.expired"),
} as const;

export const notificationStatusLabels = {
  queued: t("label.notificationStatus.queued"),
  sending: t("label.notificationStatus.sending"),
  sent: t("label.notificationStatus.sent"),
  failed: t("label.notificationStatus.failed"),
  dead: t("label.notificationStatus.dead"),
  skipped: t("label.notificationStatus.skipped"),
} as const;

export const ruleStatusLabels = {
  verified: t("label.ruleStatus.verified"),
  partially_verified: t("label.ruleStatus.partially_verified"),
  unconfirmed: t("label.ruleStatus.unconfirmed"),
  active: t("label.ruleStatus.active"),
} as const;

export const qboConnectionStatusLabels = {
  connected: t("label.qboConnectionStatus.connected"),
  needs_reauth: t("label.qboConnectionStatus.needs_reauth"),
  disconnected: t("label.qboConnectionStatus.disconnected"),
  active: t("label.qboConnectionStatus.active"),
} as const;

export const qboJobStatusLabels = {
  queued: t("label.qboJobStatus.queued"),
  running: t("label.qboJobStatus.running"),
  done: t("label.qboJobStatus.done"),
  failed: t("label.qboJobStatus.failed"),
  dead: t("label.qboJobStatus.dead"),
} as const;

export const seatLabels = {
  active: t("label.seat.active"),
  waitlist: t("label.seat.waitlist"),
  graduated: t("label.seat.graduated"),
  inactive: t("label.seat.inactive"),
} as const;

/** Roster filter and header pill. Derived from the seat and the goals, not stored. */
export const rosterStatusLabels = {
  active: t("label.rosterStatus.active"),
  ready: t("label.rosterStatus.ready"),
  graduated: t("label.rosterStatus.graduated"),
} as const;

export const relationshipLabels = {
  parent: t("label.relationship.parent"),
  guardian: t("label.relationship.guardian"),
  instructor: t("label.relationship.instructor"),
  other: t("label.relationship.other"),
} as const;

export const LABEL_GROUPS = {
  rosterStatus: rosterStatusLabels,
  relationship: relationshipLabels,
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
  timeZone: timeZoneLabels,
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
