// Every database call the dashboard makes lives here, with exact live table / RPC names.
import { t } from "../l10n/t";
import { zonedParts } from "./time";
import { attentionItemsFromRows, type AttentionCount, type AttentionItem } from "./attention";
import type { AppSupabase } from "./supabase";
import type {
  AccountContext,
  Drive,
  FamilyDrive,
  FamilyStudent,
  DriveListRow,
  Enrollment,
  Invite,
  Car,
  Lesson,
  LinkRequest,
  Reservation,
  SlotTemplate,
  Member,
  Membership,
  NotifySettings,
  QboStatus,
  Role,
  RuleProgress,
  School,
  Student,
  StudentProgressRow,
} from "./types";

export const PAGE_SIZE = 25;

/** Turn Postgres / PostgREST errors into plain language. */
export function friendly(e: unknown): string {
  const err = e as { message?: string; code?: string } | null;
  const msg = err?.message ?? String(e);
  if (err?.code === "42501") return msg.includes("permission denied") ? t("api.error.permission") : msg;
  if (err?.code === "P0002") return msg || t("api.error.notFound");
  if (err?.code === "PGRST202") return t("api.error.unavailable");
  if (/Failed to fetch|NetworkError/i.test(msg)) return t("api.error.offline");
  return msg;
}
function check<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw new Error(friendly(r.error));
  return r.data as T;
}
export interface Page<T, C> {
  rows: T[];
  next: C | null;
}

/** Row range for offset-paginated table reads. */
const pageRange = (page: number): [number, number] => [page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1];
/** Wraps one offset page; a full page means there may be another. */
const offsetPage = <T>(rows: T[], page: number): Page<T, number> => ({ rows, next: rows.length === PAGE_SIZE ? page + 1 : null });

// ---------- schools & membership ----------
export async function myMemberships(sb: AppSupabase, userId: string): Promise<Membership[]> {
  const r = await sb
    .from("school_members")
    .select(
      "school_id, user_id, role, access, schools(id, name, city, phone, timezone, default_lesson_minutes, cancel_window_hours, who_starts, package_draw, notify_settings)",
    )
    .eq("user_id", userId)
    .order("created_at");
  return check(r) as unknown as Membership[];
}
/** Claims any pending staff invites for the signed-in email. Safe to call on every sign-in. */
export async function acceptMyInvites(sb: AppSupabase): Promise<number> {
  const r = await sb.rpc("accept_my_invites");
  return r.error ? 0 : Number(r.data ?? 0);
}
export async function createSchool(sb: AppSupabase, name: string, city: string): Promise<string> {
  return check(await sb.rpc("create_school", { p_name: name, p_city: city })) as string;
}
export async function updateSchool(sb: AppSupabase, s: School): Promise<void> {
  check(
    await sb.rpc("update_school", {
      p_school_id: s.id,
      p_name: s.name,
      p_city: s.city,
      p_phone: s.phone,
      p_timezone: s.timezone,
      p_default_lesson_minutes: s.default_lesson_minutes,
      p_cancel_window_hours: s.cancel_window_hours,
      p_who_starts: s.who_starts,
    }),
  );
}

// ---------- students ----------
export interface StudentCursor {
  last: string;
  first: string;
  id: string;
}
export async function studentsPage(
  sb: AppSupabase,
  schoolId: string,
  after: StudentCursor | null,
  limit = PAGE_SIZE,
): Promise<Page<StudentProgressRow, StudentCursor>> {
  const rows = check(
    await sb.rpc("school_students_progress", {
      p_school_id: schoolId,
      p_after_last: after?.last ?? null,
      p_after_first: after?.first ?? null,
      p_after_id: after?.id ?? null,
      p_limit: limit,
    }),
  ) as StudentProgressRow[];
  const last = rows[rows.length - 1];
  return { rows, next: rows.length === limit && last ? { last: last.last_name, first: last.first_name, id: last.student_id } : null };
}
/** Walks `school_students_progress` to the end so the desk can filter and page the whole roster in the browser. */
export async function allStudentsProgress(sb: AppSupabase, schoolId: string): Promise<StudentProgressRow[]> {
  const out: StudentProgressRow[] = [];
  let cursor: StudentCursor | null = null;
  for (let i = 0; i < 20; i++) {
    const page: Page<StudentProgressRow, StudentCursor> = await studentsPage(sb, schoolId, cursor, 500);
    out.push(...page.rows);
    if (!page.next) break;
    cursor = page.next;
  }
  return out;
}
export interface NewStudent {
  first_name: string;
  last_name: string;
  birthday: string | null;
  parent_name: string;
  parent_email: string;
  instructor_id: string | null;
  package_hours: number | null;
}
export async function addStudent(sb: AppSupabase, schoolId: string, s: NewStudent): Promise<string> {
  return check(
    await sb.rpc("add_student", {
      p_school_id: schoolId,
      p_first_name: s.first_name,
      p_last_name: s.last_name,
      p_birthday: s.birthday,
      p_parent_name: s.parent_name,
      p_parent_email: s.parent_email,
      p_instructor_id: s.instructor_id,
      p_package_hours: s.package_hours,
    }),
  ) as string;
}
export async function getStudent(sb: AppSupabase, id: string): Promise<Student | null> {
  return check(
    await sb
      .from("students")
      .select(
        "id, school_id, first_name, last_name, birthday, state_code, phone, seat, permit_on, join_code, instructor_id, user_id, notes",
      )
      .eq("id", id)
      .maybeSingle(),
  ) as Student | null;
}
export type DeskHit = { kind: "student" | "staff" | "car"; id: string; title: string; subtitle: string };

/** `desk_search`: students, staff and cars the caller's RLS already shows. Under 2 characters returns nothing. */
export async function deskSearch(sb: AppSupabase, schoolId: string, q: string, limit = 12): Promise<DeskHit[]> {
  if (q.trim().length < 2) return [];
  const rows = check(await sb.rpc("desk_search", { p_school_id: schoolId, p_q: q.trim(), p_limit: limit })) as
    { kind: string; id: string; title: string; subtitle: string | null }[] | null;
  const hits: DeskHit[] = [];
  for (const row of rows ?? []) {
    if (row.kind === "student" || row.kind === "staff" || row.kind === "car") {
      hits.push({ kind: row.kind, id: row.id, title: row.title, subtitle: row.subtitle ?? "" });
    }
  }
  return hits;
}
export async function releaseStudent(sb: AppSupabase, studentId: string): Promise<unknown> {
  return check(await sb.rpc("release_student", { p_student_id: studentId }));
}
/** School asks an independent student (by the code shown in their app) to join. The STUDENT/FAMILY accepts in the app. */
export async function requestStudentLink(sb: AppSupabase, schoolId: string, code: string): Promise<unknown> {
  return check(await sb.rpc("request_student_link", { p_school_id: schoolId, p_student_code: code.trim() }));
}
export async function cancelLinkRequest(sb: AppSupabase, requestId: string): Promise<void> {
  check(await sb.rpc("cancel_student_link_request", { p_request_id: requestId }));
}
export async function linkRequestsPage(sb: AppSupabase, schoolId: string, page: number): Promise<Page<LinkRequest, number>> {
  const rows = check(
    await sb
      .from("school_link_requests")
      .select("id, school_id, student_id, status, created_at, expires_at, responded_at")
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false })
      .range(...pageRange(page)),
  ) as LinkRequest[];
  return offsetPage(rows, page);
}
export async function formerStudentsPage(sb: AppSupabase, schoolId: string, page: number): Promise<Page<Enrollment, number>> {
  const rows = check(
    await sb
      .from("school_enrollments")
      .select("id, student_id, school_id, joined_at, joined_via, left_at, left_reason, first_name, last_name")
      .eq("school_id", schoolId)
      .not("left_at", "is", null)
      .order("left_at", { ascending: false })
      .range(...pageRange(page)),
  ) as Enrollment[];
  return offsetPage(rows, page);
}

// ---------- student page tabs ----------
export async function studentLessons(sb: AppSupabase, schoolId: string, studentId: string): Promise<Lesson[]> {
  return check(
    await sb
      .from("lessons")
      .select("id, school_id, student_id, instructor_id, car_id, start_at, end_at, kind, status, name, meet, topic, drive_id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("start_at", { ascending: false })
      .limit(200),
  ) as Lesson[];
}
/** Every drive for one student, newest first, walking `list_drives` to the end. */
export async function allStudentDrives(sb: AppSupabase, studentId: string): Promise<DriveListRow[]> {
  const out: DriveListRow[] = [];
  let cursor: DriveCursor | null = null;
  for (let i = 0; i < 10; i++) {
    const page: Page<DriveListRow, DriveCursor> = await studentDrivesPage(sb, studentId, cursor, 200);
    out.push(...page.rows);
    if (!page.next) break;
    cursor = page.next;
  }
  return out;
}
export type StudentInvoice = {
  id: string;
  doc_number: string | null;
  txn_date: string;
  status: string;
  total_cents: number;
  balance_cents: number;
};
export type StudentPackage = { id: string; hours_left: number; hours_total: number; status: string };
export async function studentBilling(
  sb: AppSupabase,
  schoolId: string,
  studentId: string,
): Promise<{ invoices: StudentInvoice[]; packages: StudentPackage[] }> {
  const [invoices, packages] = await Promise.all([
    sb
      .from("invoices")
      .select("id, doc_number, txn_date, status, total_cents, balance_cents")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("txn_date", { ascending: false })
      .limit(100),
    sb
      .from("student_packages")
      .select("id, hours_left, hours_total, status")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .limit(50),
  ]);
  return { invoices: check(invoices) as StudentInvoice[], packages: check(packages) as StudentPackage[] };
}
export type FamilyLinkRow = { id: string; relationship: string; status: string; can_sign: boolean; user_id: string };
export type SupervisorRow = { id: string; name: string; relationship: string; can_sign: boolean; active: boolean };
export async function studentFamily(
  sb: AppSupabase,
  schoolId: string,
  studentId: string,
): Promise<{ links: FamilyLinkRow[]; supervisors: SupervisorRow[] }> {
  const [links, supervisors] = await Promise.all([
    sb
      .from("family_links")
      .select("id, relationship, status, can_sign, user_id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .limit(50),
    sb
      .from("supervisors")
      .select("id, name, relationship, can_sign, active")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .limit(50),
  ]);
  return { links: check(links) as FamilyLinkRow[], supervisors: check(supervisors) as SupervisorRow[] };
}
export async function createFamilyInvite(sb: AppSupabase, studentId: string, email: string): Promise<{ code: string }> {
  const out = check(await sb.rpc("create_family_invite", { p_student_id: studentId, p_email: email.trim() || undefined })) as {
    code?: string;
  } | null;
  return { code: out?.code ?? "" };
}

// ---------- progress & resources ----------
export async function ruleProgress(sb: AppSupabase, studentId: string): Promise<RuleProgress> {
  return check(await sb.rpc("student_rule_progress", { p_student_id: studentId })) as unknown as RuleProgress;
}
export async function stateResources(sb: AppSupabase, state: string, permitOn: string | null): Promise<Record<string, unknown>> {
  return check(await sb.rpc("state_resources", { p_state_code: state, p_permit_on: permitOn })) as Record<string, unknown>;
}

// ---------- drives ----------
export interface DriveCursor {
  started_at: string;
  id: string;
}
export async function pendingDrivesCount(sb: AppSupabase, schoolId: string): Promise<number> {
  const { count, error } = await sb
    .from("drives")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("status", "pending");
  if (error) throw error;
  return count ?? 0;
}

/** Pending sign-off queue for one school, newest first, keyset-paginated on the drives table (RLS-scoped). */
export type PendingDriveScope = { kind?: "lesson" | "practice"; studentId?: string; driveId?: string };

export async function pendingDrivesPage(
  sb: AppSupabase,
  schoolId: string,
  before: DriveCursor | null,
  scope: PendingDriveScope = {},
  limit = PAGE_SIZE,
): Promise<Page<Drive, DriveCursor>> {
  let q = sb
    .from("drives")
    .select(
      "id, student_id, school_id, kind, source, status, started_at, duration_minutes, night_minutes, distance_miles, start_label, end_label, notes, students(first_name, last_name)",
    )
    .eq("school_id", schoolId)
    .eq("status", "pending");
  if (scope.kind) q = q.eq("kind", scope.kind);
  if (scope.studentId) q = q.eq("student_id", scope.studentId);
  if (scope.driveId) q = q.eq("id", scope.driveId);
  if (before) q = q.or(`started_at.lt.${before.started_at},and(started_at.eq.${before.started_at},id.lt.${before.id})`);
  const rows = check(
    await q.order("started_at", { ascending: false }).order("id", { ascending: false }).limit(limit),
  ) as unknown as Drive[];
  const last = rows[rows.length - 1];
  return { rows, next: rows.length === limit && last ? { started_at: last.started_at, id: last.id } : null };
}
export async function studentDrivesPage(
  sb: AppSupabase,
  studentId: string,
  before: DriveCursor | null,
  limit = PAGE_SIZE,
): Promise<Page<DriveListRow, DriveCursor>> {
  const rows = check(
    await sb.rpc("list_drives", {
      p_student_id: studentId,
      p_before_started_at: before?.started_at ?? null,
      p_before_id: before?.id ?? null,
      p_limit: limit,
    }),
  ) as DriveListRow[];
  const last = rows[rows.length - 1];
  return { rows, next: rows.length === limit && last ? { started_at: last.started_at, id: last.id } : null };
}
/** Instructor sign-off. The backend only lets the school sign LESSON drives; practice drives are signed by family. */
export async function signLesson(sb: AppSupabase, driveId: string): Promise<unknown> {
  return check(
    await sb.rpc("sign_drive", {
      p_drive_id: driveId,
      p_method: "instructor",
      p_supervisor_id: null,
      p_initials: null,
      p_device: { client: "dashboard", ua: typeof navigator === "undefined" ? "" : navigator.userAgent.slice(0, 200) },
    }),
  );
}
export async function rejectDrive(sb: AppSupabase, driveId: string, reason: string): Promise<void> {
  if (reason.trim().length < 3) throw new Error(t("api.error.voidReason"));
  check(await sb.rpc("reject_drive", { p_drive_id: driveId, p_reason: reason }));
}
export async function voidDrive(sb: AppSupabase, driveId: string, reason: string): Promise<void> {
  if (reason.trim().length < 3) throw new Error(t("api.error.voidReason"));
  check(await sb.rpc("void_drive", { p_drive_id: driveId, p_reason: reason }));
}

/** Desk staff nudge the family about one pending practice drive. Returns how many people were queued. */
export async function remindFamily(sb: AppSupabase, driveId: string): Promise<number> {
  return Number(check(await sb.rpc("remind_family", { p_drive_id: driveId })) ?? 0);
}

// ---------- maps ----------
export type GeocodeHit = { lat: number; lng: number; label: string };

/** Address search through the geocode edge function. Never calls Nominatim. */
export async function geocodeAddress(sb: AppSupabase, address: string): Promise<GeocodeHit[]> {
  const { data, error } = await sb.functions.invoke("geocode", { body: { address } });
  if (error) {
    const e = error as { context?: { status?: number } };
    if (e.context?.status === 429) throw new Error(t("lot.error.tooMany"));
    if (e.context?.status === 401) throw new Error(t("lot.error.signIn"));
    throw new Error(t("lot.error.searchFailed"));
  }
  const results = (data as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) throw new Error(t("lot.error.searchFailed"));
  const hits: GeocodeHit[] = [];
  for (const row of results) {
    const hit = row as { lat?: unknown; lng?: unknown; label?: unknown };
    const lat = Number(hit.lat);
    const lng = Number(hit.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || typeof hit.label !== "string" || !hit.label.trim()) continue;
    hits.push({ lat, lng, label: hit.label });
  }
  return hits;
}

// ---------- reports ----------
export type ExportResult = { ok: true; url: string } | { ok: false; notDeployed: boolean; message: string };
export async function exportReport(
  sb: AppSupabase,
  body: { student_id: string; format: "pdf" | "csv"; layout?: "report" | "state"; drive_id?: string },
): Promise<ExportResult> {
  const { data, error } = await sb.functions.invoke("export-report", { body });
  if (!error) {
    const url = (data as { url?: string } | null)?.url;
    return url ? { ok: true, url } : { ok: false, notDeployed: false, message: t("api.error.exportNoLink") };
  }
  const e = error as { name?: string; message?: string; context?: { status?: number; json?: () => Promise<{ error?: string }> } };
  const status = e.context?.status;
  if (status === 404 || e.name === "FunctionsFetchError" || e.name === "FunctionsRelayError") {
    return {
      ok: false,
      notDeployed: true,
      message: t("api.error.exportOff"),
    };
  }
  let msg = e.message ?? t("api.error.exportFailed");
  try {
    const j = await e.context?.json?.();
    if (j?.error) msg = j.error;
  } catch {
    /* body not JSON */
  }
  return { ok: false, notDeployed: false, message: msg };
}

// ---------- people & scheduling ----------
export async function membersPage(sb: AppSupabase, schoolId: string, page: number, role?: Role): Promise<Page<Member, number>> {
  let q = sb.from("school_members").select("school_id, user_id, role, license_expires, color").eq("school_id", schoolId);
  if (role) q = q.eq("role", role);
  const rows = check(await q.order("created_at").range(...pageRange(page))) as Member[];
  return offsetPage(rows, page);
}
/** Hourly rate in whole cents. Only owners, admins and pay-access front desk get a number. */
export async function memberRateCents(sb: AppSupabase, schoolId: string, userId: string): Promise<number | null> {
  const v = check(await sb.rpc("member_hourly_rate_cents", { p_school_id: schoolId, p_user_id: userId }));
  return v == null ? null : Number(v);
}
export async function profileNames(sb: AppSupabase, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data } = await sb.from("profiles").select("id, full_name").in("id", ids);
  const out: Record<string, string> = {};
  for (const p of (data ?? []) as { id: string; full_name: string }[]) out[p.id] = p.full_name;
  return out;
}
export async function invitesPage(sb: AppSupabase, schoolId: string, page: number): Promise<Page<Invite, number>> {
  const rows = check(
    await sb
      .from("school_invites")
      .select("id, email, role, created_at, expires_at, accepted_at")
      .eq("school_id", schoolId)
      .is("accepted_at", null)
      .order("created_at", { ascending: false })
      .range(...pageRange(page)),
  ) as Invite[];
  return offsetPage(rows, page);
}
export async function inviteToSchool(sb: AppSupabase, schoolId: string, email: string, role: Exclude<Role, "owner">): Promise<void> {
  check(await sb.rpc("invite_to_school", { p_school_id: schoolId, p_email: email.trim(), p_role: role, p_access: {} }));
}
export async function revokeInvite(sb: AppSupabase, id: number): Promise<void> {
  check(await sb.rpc("revoke_invite", { p_invite_id: id }));
}
export async function schedule(sb: AppSupabase, schoolId: string, from: Date, to: Date): Promise<Lesson[]> {
  return check(await sb.rpc("school_schedule", { p_school_id: schoolId, p_from: from.toISOString(), p_to: to.toISOString() })) as Lesson[];
}

/** One lesson by id. Today uses this when the row is not on today's schedule. */
export async function lessonById(sb: AppSupabase, schoolId: string, id: string): Promise<Lesson | null> {
  return check(
    await sb
      .from("lessons")
      .select("id, school_id, student_id, instructor_id, car_id, start_at, end_at, kind, status, name, meet, topic, drive_id")
      .eq("school_id", schoolId)
      .eq("id", id)
      .maybeSingle(),
  ) as Lesson | null;
}

export async function attentionCounts(sb: AppSupabase, schoolId: string): Promise<AttentionCount[]> {
  const rows = check(await sb.rpc("attention_counts", { p_school_id: schoolId })) as AttentionCount[] | null;
  return rows ?? [];
}

export async function attentionItems(sb: AppSupabase, schoolId: string, limit = 50): Promise<AttentionItem[]> {
  const rows = check(await sb.rpc("attention_items", { p_school_id: schoolId, p_limit: limit }));
  return attentionItemsFromRows(rows as unknown[] | null);
}

export async function studentNames(sb: AppSupabase, schoolId: string): Promise<Record<string, string>> {
  const rows = check(await sb.from("students").select("id, first_name, last_name").eq("school_id", schoolId)) as {
    id: string;
    first_name: string;
    last_name: string;
  }[];
  const out: Record<string, string> = {};
  for (const row of rows) out[row.id] = [row.first_name, row.last_name].filter(Boolean).join(" ");
  return out;
}
export async function markLesson(sb: AppSupabase, lessonId: string, status: "taught" | "cancelled" | "no_show"): Promise<void> {
  check(await sb.rpc("mark_lesson", { p_lesson_id: lessonId, p_status: status }));
}

export type CatalogSkill = {
  id: string;
  label: string;
  sort: number;
  school_id: string | null;
  active: boolean;
};

export type SkillProgress = {
  skill_id: string;
  label: string;
  sort: number;
  times_practiced: number;
  last_practiced: string | null;
};

type SkillJoin = {
  drive_id: string;
  skill_id: string;
  skill_catalog: { label: string; sort: number } | { label: string; sort: number }[] | null;
};

function catalogOf(row: SkillJoin): { label: string; sort: number } | null {
  const cat = row.skill_catalog;
  if (!cat) return null;
  return Array.isArray(cat) ? (cat[0] ?? null) : cat;
}

/** Built-ins plus this school's own skills, minus built-ins the school hid. */
export async function listVisibleSkills(sb: AppSupabase, schoolId: string | null): Promise<CatalogSkill[]> {
  const [catalog, hides] = await Promise.all([
    check(await sb.from("skill_catalog").select("id, label, sort, school_id, active").eq("active", true)) as CatalogSkill[],
    schoolId ? (check(await sb.from("skill_hides").select("skill_id").eq("school_id", schoolId)) as { skill_id: string }[]) : [],
  ]);
  const hidden = new Set(hides.map((row) => row.skill_id));
  return catalog
    .filter((row) => row.active && (row.school_id === null ? !hidden.has(row.id) : row.school_id === schoolId))
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
}

/** Every built-in and this school's skills, including hidden built-ins, for Settings. */
export async function listSkillAdmin(sb: AppSupabase, schoolId: string): Promise<{ skills: CatalogSkill[]; hidden: Set<string> }> {
  const [catalog, hides] = await Promise.all([
    check(await sb.from("skill_catalog").select("id, label, sort, school_id, active")) as CatalogSkill[],
    check(await sb.from("skill_hides").select("skill_id").eq("school_id", schoolId)) as { skill_id: string }[],
  ]);
  const hidden = new Set(hides.map((row) => row.skill_id));
  const skills = catalog
    .filter((row) => (row.school_id === null && row.active) || (row.school_id === schoolId && row.active))
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
  return { skills, hidden };
}

export async function addSchoolSkill(sb: AppSupabase, schoolId: string, label: string): Promise<void> {
  const trimmed = label.trim();
  if (!trimmed) return;
  check(
    await sb
      .from("skill_catalog")
      .insert({ school_id: schoolId, label: trimmed.slice(0, 80), sort: 200, active: true })
      .select("id")
      .maybeSingle(),
  );
}

export async function setBuiltinHidden(sb: AppSupabase, schoolId: string, skillId: string, hidden: boolean): Promise<void> {
  if (hidden) {
    check(await sb.from("skill_hides").insert({ school_id: schoolId, skill_id: skillId }).select("skill_id").maybeSingle());
    return;
  }
  check(await sb.from("skill_hides").delete().eq("school_id", schoolId).eq("skill_id", skillId));
}

export async function driveSkillIds(sb: AppSupabase, driveId: string): Promise<string[]> {
  const rows = check(await sb.from("drive_skills").select("skill_id").eq("drive_id", driveId)) as { skill_id: string }[];
  return rows.map((row) => row.skill_id);
}

/** Catalog labels for the drives on screen, in catalog order. */
export async function driveSkillLabels(sb: AppSupabase, driveIds: string[]): Promise<Record<string, string[]>> {
  if (!driveIds.length) return {};
  const rows = check(
    await sb.from("drive_skills").select("drive_id, skill_id, skill_catalog(label, sort)").in("drive_id", driveIds),
  ) as SkillJoin[];
  const grouped = new Map<string, { label: string; sort: number }[]>();
  for (const row of rows) {
    const cat = catalogOf(row);
    if (!cat) continue;
    const list = grouped.get(row.drive_id) ?? [];
    list.push(cat);
    grouped.set(row.drive_id, list);
  }
  const out: Record<string, string[]> = {};
  for (const [id, list] of grouped) {
    out[id] = list.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label)).map((row) => row.label);
  }
  return out;
}

export async function setDriveSkills(sb: AppSupabase, driveId: string, skillIds: string[]): Promise<void> {
  check(await sb.rpc("set_drive_skills", { p_drive_id: driveId, p_skill_ids: skillIds }));
}

export async function studentSkillProgress(sb: AppSupabase, studentId: string): Promise<SkillProgress[]> {
  return (check(await sb.rpc("student_skill_progress", { p_student_id: studentId })) ?? []) as SkillProgress[];
}

export type LessonMarkPayload = {
  lessonId: string;
  status: "taught" | "no_show" | "cancelled";
  skillIds?: string[];
  driveId?: string | null;
  newDriveId?: string;
  studentId?: string | null;
  startedAt?: string;
  endedAt?: string;
  zone?: string;
};

/**
 * Mark the lesson, then save skills. A lesson with no drive yet gets a pending
 * lesson drive only when skills were chosen, so Skip does not open a sign-off.
 * The new drive is removed if the skill save is refused.
 */
function localDateOf(iso: string, zone: string): string {
  const parts = zonedParts(new Date(iso), zone || "UTC");
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export async function commitLessonMark(sb: AppSupabase, payload: LessonMarkPayload): Promise<void> {
  await markLesson(sb, payload.lessonId, payload.status);
  const skillIds = payload.status === "taught" ? (payload.skillIds ?? []) : [];
  if (!skillIds.length) return;
  const studentId = payload.studentId ?? "";
  if (!studentId) throw new Error(t("api.error.notFound"));
  const existing = payload.driveId ?? null;
  const driveId = existing || payload.newDriveId || crypto.randomUUID();
  const zone = payload.zone || "UTC";
  const startedAt = payload.startedAt ?? new Date().toISOString();
  if (!existing) {
    const inserted = await sb.from("drives").insert({
      id: driveId,
      student_id: studentId,
      kind: "lesson",
      source: "instructor",
      status: "pending",
      started_at: startedAt,
      ended_at: payload.endedAt ?? startedAt,
      local_date: localDateOf(startedAt, zone),
      tz: zone,
      distance_miles: 0,
    });
    if (inserted.error && inserted.error.code !== "23505") throw new Error(friendly(inserted.error));
  }
  try {
    await setDriveSkills(sb, driveId, skillIds);
  } catch (error) {
    if (!existing) await sb.from("drives").delete().eq("id", driveId);
    throw error;
  }
}

// ---------- QuickBooks (read-only status in v1) ----------
export async function qboStatus(sb: AppSupabase, schoolId: string): Promise<QboStatus | null> {
  const rows = check(await sb.rpc("qbo_sync_status", { p_school_id: schoolId })) as QboStatus[] | null;
  return rows?.[0] ?? null;
}

/** Starts Intuit OAuth via qbo-connect edge function. Returns authorize URL. */
export async function qboConnect(sb: AppSupabase, schoolId: string): Promise<{ url: string } | { notDeployed: true; message: string }> {
  const { data, error } = await sb.functions.invoke("qbo-connect", { body: { school_id: schoolId } });
  if (!error) {
    const url = (data as { url?: string } | null)?.url;
    if (url) return { url };
    return { notDeployed: true, message: t("api.error.qboNoUrl") };
  }
  const e = error as { name?: string; context?: { status?: number } };
  if (e.context?.status === 404 || e.name === "FunctionsFetchError" || e.name === "FunctionsRelayError") {
    return { notDeployed: true, message: t("api.error.qboOff") };
  }
  throw error;
}

/** Revokes the QuickBooks link through the qbo-connect edge function. */
export async function qboDisconnect(sb: AppSupabase, schoolId: string): Promise<void> {
  const { error } = await sb.functions.invoke("qbo-connect", { body: { school_id: schoolId, action: "disconnect" } });
  if (error) throw error;
}

export async function updateNotifySettings(sb: AppSupabase, schoolId: string, settings: Partial<NotifySettings>): Promise<void> {
  check(await sb.rpc("update_notify_settings", { p_school_id: schoolId, p_settings: settings }));
}

export async function qboSyncNow(sb: AppSupabase, schoolId: string): Promise<void> {
  const { error } = await sb.rpc("qbo_request_sync", { p_school_id: schoolId });
  if (error) throw error;
}

// ---------- board (cars + offline-aware lesson marks) ----------
export async function listCars(sb: AppSupabase, schoolId: string): Promise<Car[]> {
  return check(
    await sb
      .from("cars")
      .select(
        "id, school_id, name, plate, color, model, dual_control, assigned_user_id, odo_miles, service_due, inspect_due, reg_due, ins_due, notes, active",
      )
      .eq("school_id", schoolId)
      .eq("active", true)
      .order("name"),
  ) as Car[];
}

/**
 * Reassign instructor (and optional car) on a booked lesson.
 * Requires migration supabase/migrations/_NOT_APPLIED_reassign_lesson.sql (NOT applied on live yet).
 */
export async function reassignLesson(sb: AppSupabase, lessonId: string, instructorId: string, carId: string | null = null): Promise<void> {
  check(
    await sb.rpc("reassign_lesson", {
      p_lesson_id: lessonId,
      p_instructor_id: instructorId,
      p_car_id: carId,
    }),
  );
}

// ---------- plan / templates / booking ----------
export async function listSlotTemplates(sb: AppSupabase, schoolId: string): Promise<SlotTemplate[]> {
  return check(
    await sb
      .from("slot_templates")
      .select(
        "id, school_id, instructor_id, car_id, lot_id, name, kind, duration_minutes, travel_before_minutes, travel_after_minutes, days, window_start, window_end, meet, min_notice_hours, max_advance_days, note, active, created_at",
      )
      .eq("school_id", schoolId)
      .order("name"),
  ) as SlotTemplate[];
}

export async function listReservations(sb: AppSupabase, schoolId: string, from: Date, to: Date): Promise<Reservation[]> {
  return check(
    await sb
      .from("reservations")
      .select(
        "id, school_id, student_id, instructor_id, car_id, template_id, lesson_id, start_at, end_at, travel_before_minutes, travel_after_minutes, meet, kind, status, note, decline_reason, created_at",
      )
      .eq("school_id", schoolId)
      .gte("start_at", from.toISOString())
      .lt("start_at", to.toISOString())
      .order("start_at"),
  ) as Reservation[];
}

export async function addSlotTemplate(
  sb: AppSupabase,
  args: {
    schoolId: string;
    instructorId: string;
    name: string;
    kind?: string;
    durationMinutes?: number;
    travelBefore?: number;
    travelAfter?: number;
    days?: number[];
    windowStart?: string;
    windowEnd?: string;
    meet?: string;
    carId?: string | null;
    minNoticeHours?: number;
    maxAdvanceDays?: number;
    note?: string;
  },
): Promise<string> {
  return check(
    await sb.rpc("add_slot_template", {
      p_school_id: args.schoolId,
      p_instructor_id: args.instructorId,
      p_name: args.name,
      p_kind: args.kind ?? "btw",
      p_duration_minutes: args.durationMinutes ?? 60,
      p_travel_before_minutes: args.travelBefore ?? 0,
      p_travel_after_minutes: args.travelAfter ?? 15,
      p_days: args.days ?? [1, 2, 3, 4, 5],
      p_window_start: args.windowStart ?? "09:00",
      p_window_end: args.windowEnd ?? "17:00",
      p_meet: args.meet ?? "lot",
      p_car_id: args.carId ?? null,
      p_min_notice_hours: args.minNoticeHours ?? 24,
      p_max_advance_days: args.maxAdvanceDays ?? 14,
      p_note: args.note ?? "",
    }),
  ) as string;
}

export async function bookLesson(
  sb: AppSupabase,
  args: {
    schoolId: string;
    studentId: string;
    instructorId: string;
    start: string;
    end: string;
    meet?: string;
    kind?: string;
    carId?: string | null;
    travelBefore?: number;
    travelAfter?: number;
    notes?: string;
    templateId?: string | null;
  },
): Promise<string> {
  return check(
    await sb.rpc("book_lesson", {
      p_school_id: args.schoolId,
      p_student_id: args.studentId,
      p_instructor_id: args.instructorId,
      p_start: args.start,
      p_end: args.end,
      p_meet: args.meet ?? "lot",
      p_kind: args.kind ?? "btw",
      p_car_id: args.carId ?? null,
      p_travel_before_minutes: args.travelBefore ?? 0,
      p_travel_after_minutes: args.travelAfter ?? 15,
      p_notes: args.notes ?? "",
      p_template_id: args.templateId ?? null,
    }),
  ) as string;
}

export async function addBlock(
  sb: AppSupabase,
  schoolId: string,
  instructorId: string,
  start: string,
  end: string,
  name = t("cal.label.blocked"),
): Promise<string> {
  return check(
    await sb.rpc("add_block", {
      p_school_id: schoolId,
      p_instructor_id: instructorId,
      p_start: start,
      p_end: end,
      p_name: name,
    }),
  ) as string;
}

export async function acceptReservation(sb: AppSupabase, reservationId: string): Promise<string> {
  return check(await sb.rpc("accept_reservation", { p_reservation_id: reservationId })) as string;
}

export async function declineReservation(sb: AppSupabase, reservationId: string, reason: string): Promise<void> {
  if (reason.trim().length < 1) throw new Error(t("api.error.declineReason"));
  check(await sb.rpc("decline_reservation", { p_reservation_id: reservationId, p_reason: reason.trim() }));
}

// ---------- packages / pay ----------
export async function listPackageCatalog(sb: AppSupabase, schoolId: string): Promise<import("./types").PackageCatalog[]> {
  return check(
    await sb
      .from("package_catalog_desk")
      .select("id, school_id, name, hours, price_cents, kind, active")
      .eq("school_id", schoolId)
      .eq("active", true)
      .order("hours"),
  ) as import("./types").PackageCatalog[];
}

export async function upsertPackageCatalog(
  sb: AppSupabase,
  row: { id?: string; schoolId: string; name: string; hours: number; priceCents: number; kind?: string },
): Promise<string> {
  if (row.id) {
    check(
      await sb
        .from("package_catalog")
        .update({ name: row.name, hours: row.hours, price_cents: row.priceCents, kind: row.kind ?? "btw" })
        .eq("id", row.id)
        .eq("school_id", row.schoolId)
        .select("id")
        .single(),
    );
    return row.id;
  }
  const data = check(
    await sb
      .from("package_catalog")
      .insert({
        school_id: row.schoolId,
        name: row.name,
        hours: row.hours,
        price_cents: row.priceCents,
        kind: row.kind ?? "btw",
        active: true,
      })
      .select("id")
      .single(),
  ) as { id: string };
  return data.id;
}

export async function deactivatePackage(sb: AppSupabase, schoolId: string, id: string): Promise<void> {
  check(await sb.from("package_catalog").update({ active: false }).eq("id", id).eq("school_id", schoolId));
}

export async function assignStudentPackage(
  sb: AppSupabase,
  args: { schoolId: string; studentId: string; catalogId: string; hours: number },
): Promise<string> {
  // Prefer RPC when migration applied; fall back to table write.
  try {
    const id = check(
      await sb.rpc("assign_student_package", {
        p_school_id: args.schoolId,
        p_student_id: args.studentId,
        p_catalog_id: args.catalogId,
      }),
    );
    return String(id);
  } catch {
    const data = check(
      await sb
        .from("student_packages")
        .insert({
          school_id: args.schoolId,
          student_id: args.studentId,
          catalog_id: args.catalogId,
          hours_total: args.hours,
          hours_left: args.hours,
          status: "active",
        })
        .select("id")
        .single(),
    ) as { id: string };
    return data.id;
  }
}

export async function listInvoices(sb: AppSupabase, schoolId: string): Promise<import("./types").Invoice[]> {
  return check(
    await sb
      .from("invoices")
      .select(
        "id, school_id, student_id, doc_number, txn_date, due_date, total_cents, balance_cents, status, memo, sync_status, created_at, students(first_name, last_name)",
      )
      .eq("school_id", schoolId)
      .order("txn_date", { ascending: false })
      .limit(100),
  ) as import("./types").Invoice[];
}

export async function recordPayment(
  sb: AppSupabase,
  args: {
    schoolId: string;
    customerId: string;
    invoiceId?: string | null;
    studentId?: string | null;
    amountCents: number;
    method?: string;
    reference?: string;
    receivedOn?: string;
  },
): Promise<string> {
  if (!Number.isInteger(args.amountCents) || args.amountCents <= 0) throw new Error(t("api.error.paymentAmount"));
  const id = check(
    await sb.rpc("record_invoice_payment", {
      p_school_id: args.schoolId,
      p_customer_id: args.customerId,
      p_invoice_id: args.invoiceId ?? null,
      p_student_id: args.studentId ?? null,
      p_amount_cents: args.amountCents,
      p_method: args.method ?? "cash",
      p_reference: args.reference ?? "",
      p_received_on: args.receivedOn ?? null,
    }),
  );
  return String(id);
}

export type InvoiceTotals = { outstanding_cents: number; collected_cents: number };

/** Outstanding balance and money received between two dates (inclusive), summed by the server. */
export async function invoiceTotals(sb: AppSupabase, schoolId: string, from: string, to: string): Promise<InvoiceTotals> {
  const data = check(await sb.rpc("invoice_money_totals", { p_school_id: schoolId, p_month_start: from, p_month_end: to })) as
    InvoiceTotals[] | InvoiceTotals | null;
  const row = Array.isArray(data) ? data[0] : data;
  return { outstanding_cents: Number(row?.outstanding_cents ?? 0), collected_cents: Number(row?.collected_cents ?? 0) };
}

export async function listBillingCustomers(
  sb: AppSupabase,
  schoolId: string,
): Promise<{ id: string; display_name: string; student_id: string | null }[]> {
  return check(
    await sb.from("billing_customers").select("id, display_name, student_id").eq("school_id", schoolId).order("display_name").limit(200),
  ) as { id: string; display_name: string; student_id: string | null }[];
}

// ---------- fleet ----------
export async function listLots(sb: AppSupabase, schoolId: string): Promise<import("./types").Lot[]> {
  return check(
    await sb.from("lots").select("id, school_id, name, lat, lng, is_default").eq("school_id", schoolId).order("name"),
  ) as import("./types").Lot[];
}

export async function addLot(sb: AppSupabase, schoolId: string, name: string, isDefault = false): Promise<string> {
  return String(check(await sb.rpc("add_lot", { p_school_id: schoolId, p_name: name, p_is_default: isDefault })));
}

export async function addCar(
  sb: AppSupabase,
  args: { schoolId: string; name: string; plate?: string; color?: string; model?: string; assignedUserId?: string | null },
): Promise<string> {
  return String(
    check(
      await sb.rpc("add_car", {
        p_school_id: args.schoolId,
        p_name: args.name,
        p_plate: args.plate ?? "",
        p_color: args.color ?? "#1156C1",
        p_model: args.model ?? "",
        p_assigned_user_id: args.assignedUserId ?? null,
        p_odo_miles: 0,
      }),
    ),
  );
}

export async function updateCarCompliance(
  sb: AppSupabase,
  carId: string,
  schoolId: string,
  patch: Partial<{
    service_due: string | null;
    inspect_due: string | null;
    reg_due: string | null;
    ins_due: string | null;
    dual_control: boolean;
    notes: string;
    assigned_user_id: string | null;
    odo_miles: number;
  }>,
): Promise<void> {
  try {
    check(await sb.rpc("update_car_compliance", { p_car_id: carId, p_school_id: schoolId, p_patch: patch }));
  } catch {
    check(await sb.from("cars").update(patch).eq("id", carId).eq("school_id", schoolId));
  }
}

export async function updateLotCoords(
  sb: AppSupabase,
  lotId: string,
  schoolId: string,
  lat: number | null,
  lng: number | null,
): Promise<void> {
  try {
    check(await sb.rpc("update_lot_coords", { p_lot_id: lotId, p_school_id: schoolId, p_lat: lat, p_lng: lng }));
  } catch {
    check(await sb.from("lots").update({ lat, lng }).eq("id", lotId).eq("school_id", schoolId));
  }
}

// ---------- instructor pay ----------
export type InstructorPayRow = { instructor_id: string; hours: number; rate_cents: number; amount_cents: number };
export type InstructorPay = { rows: InstructorPayRow[]; total_cents: number };

/** Rows and the total row for a period. Both come from the server. */
export async function computeInstructorPay(
  sb: AppSupabase,
  schoolId: string,
  periodStart: string,
  periodEnd: string,
): Promise<InstructorPay> {
  const args = { p_school_id: schoolId, p_period_start: periodStart, p_period_end: periodEnd };
  const [rows, total] = await Promise.all([sb.rpc("compute_instructor_pay_cents", args), sb.rpc("instructor_pay_total_cents", args)]);
  return {
    rows: (check(rows) as InstructorPayRow[]).map((r) => ({
      instructor_id: r.instructor_id,
      hours: Number(r.hours),
      rate_cents: Number(r.rate_cents),
      amount_cents: Number(r.amount_cents),
    })),
    total_cents: Number(check(total) ?? 0),
  };
}

// ---------- family page ----------
/** Who the signed-in person is: staff, family, a student, or new. Routing reads the rows, not a label. */
export async function myAccountContext(sb: AppSupabase): Promise<AccountContext> {
  const raw = check(await sb.rpc("my_account_context")) as unknown as Partial<AccountContext> | null;
  return {
    staff: Array.isArray(raw?.staff) ? raw.staff : [],
    family: Array.isArray(raw?.family) ? raw.family : [],
    student: typeof raw?.student === "string" ? raw.student : null,
    account_type: raw?.account_type ?? "new",
  };
}

export type RedeemStatus = "ok" | "invalid" | "expired" | "rate_limited" | "own_code" | "needs_account";
export async function redeemFamilyInvite(sb: AppSupabase, code: string): Promise<RedeemStatus> {
  const out = check(await sb.rpc("redeem_family_invite", { p_code: code.trim() })) as unknown as { status?: string } | null;
  return (out?.status ?? "invalid") as RedeemStatus;
}

/** Students the family page shows, with the school's name, time zone and lesson length. */
export async function familyStudents(sb: AppSupabase, ids: string[]): Promise<FamilyStudent[]> {
  if (!ids.length) return [];
  return check(
    await sb
      .from("students")
      .select("id, first_name, last_name, school_id, instructor_id, schools(name, phone, timezone, default_lesson_minutes)")
      .in("id", ids),
  ) as unknown as FamilyStudent[];
}

export interface FamilyDriveCursor {
  started_at: string;
  id: string;
}
/** Practice drives this family member may sign for one student, newest first. Empty without `can_sign`. */
export async function familyPendingDrives(
  sb: AppSupabase,
  studentId: string,
  before: FamilyDriveCursor | null,
  limit = PAGE_SIZE,
): Promise<Page<FamilyDrive, FamilyDriveCursor>> {
  const rows = check(
    await sb.rpc("family_pending_drives", {
      p_student_id: studentId,
      p_before_started_at: before?.started_at,
      p_before_id: before?.id,
      p_limit: limit,
    }),
  ) as FamilyDrive[];
  const last = rows[rows.length - 1];
  return { rows, next: rows.length === limit && last ? { started_at: last.started_at, id: last.drive_id } : null };
}

/** A parent signs a practice drive from their own account. The server checks the link and `can_sign`. */
export async function signPracticeDrive(sb: AppSupabase, driveId: string): Promise<unknown> {
  return check(
    await sb.rpc("sign_drive", {
      p_drive_id: driveId,
      p_method: "family_account",
      p_supervisor_id: null,
      p_initials: null,
      p_device: { client: "family_web", ua: typeof navigator === "undefined" ? "" : navigator.userAgent.slice(0, 200) },
    }),
  );
}

/** Invoices the family can see. RLS hides drafts and other students. */
export async function familyInvoices(sb: AppSupabase, studentId: string): Promise<StudentInvoice[]> {
  return check(
    await sb
      .from("invoices")
      .select("id, doc_number, txn_date, status, total_cents, balance_cents")
      .eq("student_id", studentId)
      .order("txn_date", { ascending: false })
      .limit(100),
  ) as StudentInvoice[];
}

export async function requestSlot(
  sb: AppSupabase,
  args: {
    schoolId: string;
    studentId: string;
    instructorId: string;
    startAt: string;
    endAt: string;
    meet?: string;
    note?: string;
  },
): Promise<string> {
  return String(
    check(
      await sb.rpc("request_slot", {
        p_school_id: args.schoolId,
        p_student_id: args.studentId,
        p_instructor_id: args.instructorId,
        p_start: args.startAt,
        p_end: args.endAt,
        p_meet: args.meet ?? "lot",
        p_note: args.note ?? "",
      }),
    ),
  );
}

// ---------- skills / checklist ----------
export type ChecklistItem = { student_id: string; item_key: string; label: string; done: boolean; source: string };

export async function listStudentChecklist(sb: AppSupabase, studentId: string): Promise<ChecklistItem[]> {
  return check(
    await sb.from("student_checklist").select("student_id, item_key, label, done, source").eq("student_id", studentId).order("item_key"),
  ) as ChecklistItem[];
}

export async function setChecklistItem(sb: AppSupabase, studentId: string, itemKey: string, done: boolean): Promise<void> {
  try {
    check(await sb.rpc("set_student_checklist_item", { p_student_id: studentId, p_item_key: itemKey, p_done: done }));
  } catch {
    check(await sb.from("student_checklist").update({ done }).eq("student_id", studentId).eq("item_key", itemKey));
  }
}

export async function upsertChecklistItem(
  sb: AppSupabase,
  args: { studentId: string; itemKey: string; label: string; done?: boolean },
): Promise<void> {
  try {
    check(
      await sb.rpc("upsert_student_checklist_item", {
        p_student_id: args.studentId,
        p_item_key: args.itemKey,
        p_label: args.label,
        p_done: args.done ?? false,
      }),
    );
  } catch {
    check(
      await sb.from("student_checklist").upsert({
        student_id: args.studentId,
        item_key: args.itemKey,
        label: args.label,
        done: args.done ?? false,
        source: "school",
      }),
    );
  }
}
