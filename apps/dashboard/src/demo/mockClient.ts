// A tiny in-memory stand-in for supabase-js used by demo mode and tests. No network.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";
import { daysUntil } from "../lib/due";
import { demo } from "./data";

type Row = Record<string, unknown>;
type Res = { data: unknown; error: null | { message: string; code?: string } };

class Query implements PromiseLike<Res> {
  private filters: ((r: Row) => boolean)[] = [];
  private from = 0;
  private to = Infinity;
  private one: "single" | "maybe" | null = null;
  private wantCount = false;
  private headOnly = false;
  constructor(private rows: Row[]) {}
  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (opts?.count) this.wantCount = true;
    if (opts?.head) this.headOnly = true;
    return this;
  }
  order() {
    return this;
  }
  or() {
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  neq(c: string, v: unknown) {
    this.filters.push((r) => r[c] !== v);
    return this;
  }
  in(c: string, v: unknown[]) {
    this.filters.push((r) => v.includes(r[c]));
    return this;
  }
  is(c: string, v: unknown) {
    this.filters.push((r) => (r[c] ?? null) === v);
    return this;
  }
  not(c: string, _op: string, v: unknown) {
    this.filters.push((r) => (r[c] ?? null) !== v);
    return this;
  }
  gte(c: string, v: string) {
    this.filters.push((r) => String(r[c]) >= v);
    return this;
  }
  lt(c: string, v: string) {
    this.filters.push((r) => String(r[c]) < v);
    return this;
  }
  lte(c: string, v: string) {
    this.filters.push((r) => String(r[c]) <= v);
    return this;
  }
  gt(c: string, v: string) {
    this.filters.push((r) => String(r[c]) > v);
    return this;
  }
  limit(n: number) {
    this.to = this.from + n - 1;
    return this;
  }
  range(a: number, b: number) {
    this.from = a;
    this.to = b;
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  insert(row: Row | Row[]) {
    const rows = Array.isArray(row) ? row : [row];
    for (const r of rows) this.rows.push({ id: r.id ?? `row-${Date.now()}`, ...r });
    return this;
  }
  update(patch: Row) {
    const hit = this.rows.filter((r) => this.filters.every((f) => f(r)));
    for (const r of hit) Object.assign(r, patch);
    return this;
  }
  delete() {
    const keep = this.rows.filter((r) => !this.filters.every((f) => f(r)));
    this.rows.length = 0;
    this.rows.push(...keep);
    return this;
  }
  then<A, B>(ok?: ((v: Res) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    const all = this.rows.filter((r) => this.filters.every((f) => f(r)));
    const hit = all.slice(this.from, this.to + 1);
    const data = this.headOnly ? null : this.one ? (hit[0] ?? null) : hit;
    const res: Res & { count?: number | null } = { data, error: null };
    if (this.wantCount) res.count = all.length;
    return Promise.resolve(res).then(ok, bad);
  }
}

const ATTENTION_KIND_ORDER = [
  "drive_waiting_school",
  "drive_waiting_family",
  "request_new",
  "lesson_unmarked",
  "lesson_no_car",
  "staff_license_expiring",
  "car_due",
  "invoice_overdue",
  "student_milestone",
];

const DEMO_ZONE = "America/Chicago";

/** Whole cents on the member row. Staff and Instructor Pay both read this. */
export function demoRateCents(userId: string): number | null {
  const member = demo.tables.school_members.find((row) => row.user_id === userId);
  if (!member || member.hourly_rate_cents == null) return null;
  return Number(member.hourly_rate_cents);
}

function demoAttentionRows(): Record<string, unknown>[] {
  const over = demoRoleOverride();
  const role = over.role ?? "owner";
  const pay = role === "owner" || role === "admin" || Boolean(over.pay);
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const bag = globalThis as typeof globalThis & {
    __LL_ATTENTION_CALLS__?: number;
    __LL_ATTENTION_ROWS__?: Record<string, unknown>[] | null;
  };
  bag.__LL_ATTENTION_CALLS__ = (bag.__LL_ATTENTION_CALLS__ ?? 0) + 1;
  if (bag.__LL_ATTENTION_ROWS__) return bag.__LL_ATTENTION_ROWS__;
  const students = demo.tables.students;
  const pendingDrives = (demo.tables.drives as { id: string; student_id: string; kind: string; status: string; started_at: string }[])
    .filter((drive) => drive.status === "pending")
    .map((drive) => {
      const student = students.find((row) => row.id === drive.student_id);
      return {
        kind: drive.kind === "lesson" ? "drive_waiting_school" : "drive_waiting_family",
        entity: "drives",
        entity_id: drive.id,
        happened_at: drive.started_at,
        severity: "high",
        args: {
          student_id: drive.student_id,
          first_name: student?.first_name,
          last_name: student?.last_name,
          instructor_id: student?.instructor_id,
        },
      };
    });
  const jordan = students.find((row) => row.id === "s-1");
  const priya = demo.tables.school_members.find((row) => row.user_id === "u-3");
  const practiceLeft = jordan ? Math.max(0, Number(jordan.hour_goal) - Number(jordan.practice_hours)) : 0;
  let rows: Record<string, unknown>[] = [
    ...pendingDrives,
    {
      kind: "lesson_unmarked",
      entity: "lessons",
      entity_id: "l-1",
      happened_at: ago(1),
      severity: "high",
      args: { student_id: "s-1", first_name: "Jordan", last_name: "Castillo", instructor_id: "u-2" },
    },
    {
      kind: "request_new",
      entity: "reservations",
      entity_id: "res-1",
      happened_at: ago(2),
      severity: "medium",
      args: { student_id: "s-1", first_name: "Jordan", last_name: "Castillo", instructor_id: "u-2" },
    },
    {
      kind: "lesson_no_car",
      entity: "lessons",
      entity_id: "l-2",
      happened_at: ago(4),
      severity: "high",
      args: { student_id: "s-2", first_name: "Maya", last_name: "Chen", instructor_id: "u-3" },
    },
    {
      kind: "staff_license_expiring",
      entity: "school_members",
      entity_id: "u-3",
      happened_at: ago(5),
      severity: "medium",
      args: {
        full_name: "Priya Shah",
        role: "instructor",
        days_left: priya?.license_expires ? daysUntil(String(priya.license_expires), DEMO_ZONE) : 0,
      },
    },
    {
      kind: "car_due",
      entity: "cars",
      entity_id: "car-2",
      happened_at: ago(6),
      severity: "medium",
      args: { name: "White Corolla", assigned_user_id: "u-3" },
    },
    {
      kind: "student_milestone",
      entity: "students",
      entity_id: "s-1",
      happened_at: ago(8),
      severity: "medium",
      args: {
        student_id: "s-1",
        first_name: "Jordan",
        last_name: "Castillo",
        instructor_id: "u-2",
        requirements: [
          {
            requirement: "total",
            remaining_minutes: practiceLeft * 60,
            target_minutes: Number(jordan?.hour_goal ?? 30) * 60,
          },
        ],
      },
    },
    {
      kind: "invoice_overdue",
      entity: "invoices",
      entity_id: "inv-1",
      happened_at: ago(10),
      severity: "high",
      args: { student_id: "s-1", first_name: "Jordan", last_name: "Castillo", doc_number: "INV-1001", balance_cents: 20000 },
    },
  ];
  if (!pay) rows = rows.filter((row) => row.kind !== "invoice_overdue");
  if (role === "instructor") {
    rows = rows.filter((row) => {
      const args = (row.args ?? {}) as Record<string, unknown>;
      if (row.kind === "staff_license_expiring") return row.entity_id === "u-2";
      if (row.kind === "car_due") return args.assigned_user_id === "u-2";
      if (row.kind === "invoice_overdue" || row.kind === "drive_waiting_family") return false;
      return args.instructor_id === "u-2";
    });
  }
  return rows;
}

function demoRoleOverride(): { role?: string; pay?: boolean } {
  const bag = globalThis as typeof globalThis & { __LL_DEMO_ROLE__?: string; __LL_DEMO_PAY__?: boolean };
  // "family" is a parent with no school role (the /family page).
  const allowed = ["owner", "admin", "front_desk", "instructor", "family"];
  if (bag.__LL_DEMO_ROLE__ && allowed.includes(bag.__LL_DEMO_ROLE__)) {
    return { role: bag.__LL_DEMO_ROLE__, pay: Boolean(bag.__LL_DEMO_PAY__) };
  }
  if (typeof location === "undefined") return {};
  const role = new URLSearchParams(location.search).get("demoRole");
  if (!role || !allowed.includes(role)) return {};
  return { role, pay: new URLSearchParams(location.search).get("demoPay") === "1" };
}

export function createMockClient(): SupabaseClient<Database> {
  const t = demo.tables;
  const withSchool = (m: Row): Row => ({ ...m, schools: t.schools.find((s) => s.id === m.school_id) ?? null });
  function setDriveStatus(id: unknown, status: string, onlyKind?: string): null {
    const drive = (t.drives as Row[]).find((d) => d.id === id && d.status === "pending");
    if (!drive || (onlyKind && drive.kind !== onlyKind)) throw new Error("Drive not found");
    drive.status = status;
    return null;
  }
  function labelsFor(driveId: unknown): string[] {
    const ids = new Set((t.drive_skills as Row[]).filter((row) => row.drive_id === driveId).map((row) => row.skill_id));
    return (t.skill_catalog as Row[])
      .filter((skill) => ids.has(skill.id))
      .sort((a, b) => Number(a.sort) - Number(b.sort) || String(a.label).localeCompare(String(b.label)))
      .map((skill) => String(skill.label));
  }
  const familyMode = () => demoRoleOverride().role === "family";
  /** Linked teens for the demo parent. A staff demo is also a parent when `__LL_DEMO_FAMILY__` is set. */
  const familyLinks = () => {
    const bag = globalThis as typeof globalThis & { __LL_DEMO_FAMILY__?: boolean; __LL_DEMO_CAN_SIGN__?: boolean };
    if (!familyMode() && !bag.__LL_DEMO_FAMILY__) return [];
    const canSign = bag.__LL_DEMO_CAN_SIGN__ !== false;
    return t.students
      .filter((s) => s.id === "s-1" || s.id === "s-2")
      .map((s) => ({
        student_id: s.id,
        first_name: s.first_name,
        last_name: s.last_name,
        school_name: t.schools[0]?.name ?? "",
        can_sign: canSign,
      }));
  };
  const rpcs: Record<string, (a: Row) => unknown> = {
    my_account_context: () => {
      const family = familyLinks();
      const staff = familyMode()
        ? []
        : t.school_members
            .filter((m) => m.user_id === demo.me)
            .map((m) => ({ school_id: m.school_id, school_name: t.schools[0]?.name ?? "", role: m.role, access: m.access }));
      return { staff, family, student: null, account_type: staff.length ? "staff" : family.length ? "family" : "new" };
    },
    family_pending_drives: (a) => {
      const link = familyLinks().find((l) => l.student_id === a.p_student_id && l.can_sign);
      if (!link) return [];
      return (t.drives as Row[])
        .filter((d) => d.student_id === a.p_student_id && d.status === "pending" && d.kind === "practice")
        .map((d) => ({
          drive_id: d.id,
          student_id: d.student_id,
          first_name: link.first_name,
          started_at: d.started_at,
          duration_minutes: d.duration_minutes,
          night_minutes: d.night_minutes,
          distance_miles: d.distance_miles,
          supervisor_name: "Dana Whitfield",
          skill_labels: labelsFor(d.id),
          source: d.source,
          manual: d.source === "manual",
        }));
    },
    redeem_family_invite: (a) => ({
      status:
        String(a.p_code ?? "")
          .trim()
          .toUpperCase() === "LL-FAMILY"
          ? "ok"
          : "invalid",
    }),
    school_students_progress: (a) =>
      t.students
        .filter((s) => s.school_id === a.p_school_id)
        .sort((x, y) => String(x.last_name).localeCompare(String(y.last_name)))
        .filter((s) => !a.p_after_last || String(s.last_name) > String(a.p_after_last))
        .slice(0, Number(a.p_limit ?? 25))
        .map((s) => ({
          student_id: s.id,
          first_name: s.first_name,
          last_name: s.last_name,
          seat: s.seat,
          instructor_id: s.instructor_id,
          practice_hours: s.practice_hours,
          night_hours: s.night_hours,
          school_hours: s.school_hours,
          hour_goal: s.hour_goal,
          night_goal: s.night_goal,
          pending_drives: t.drives.filter((d) => d.student_id === s.id && d.status === "pending").length,
          last_drive_at: t.drives.find((d) => d.student_id === s.id)?.started_at ?? null,
        })),
    student_rule_progress: (a) => {
      const student = t.students.find((row) => row.id === a.p_student_id);
      const practice = Number(student?.practice_hours ?? 0);
      const night = Number(student?.night_hours ?? 0);
      const hourGoal = Number(student?.hour_goal ?? 30);
      const nightGoal = Number(student?.night_goal ?? 10);
      const totalLeft = Math.max(0, hourGoal - practice);
      const nightLeft = Math.max(0, nightGoal - night);
      const still = [
        totalLeft > 0 ? `${totalLeft.toFixed(1)} more hours of supervised driving` : "",
        nightLeft > 0 ? `${nightLeft.toFixed(1)} more hours at night` : "",
      ].filter(Boolean);
      return {
        ...demo.progress,
        student_id: a.p_student_id,
        requirements: [
          {
            key: "total",
            label: "Total supervised driving",
            required_minutes: hourGoal * 60,
            credited_minutes: practice * 60,
            pending_minutes: 0,
            remaining_minutes: totalLeft * 60,
            met: totalLeft === 0,
          },
          {
            key: "night",
            label: "Night driving",
            required_minutes: nightGoal * 60,
            credited_minutes: night * 60,
            pending_minutes: 0,
            remaining_minutes: nightLeft * 60,
            met: nightLeft === 0,
          },
        ],
        all_met: totalLeft === 0 && nightLeft === 0,
        still_needed: still,
      };
    },
    state_resources: () => demo.resources,
    list_drives: (a) =>
      t.drives
        .filter((d) => d.student_id === a.p_student_id)
        .map((d) => ({
          ...d,
          supervisor_name: "Parent",
          local_date: String(d.started_at).slice(0, 10),
          has_route: true,
          locked_at: null,
          weather_minutes: 0,
          skill_labels: labelsFor(d.id),
          manual: d.source === "manual",
        })),
    school_schedule: (a) => demo.lessons.filter((l) => l.start_at >= String(a.p_from) && l.start_at < String(a.p_to)),
    mark_lesson: (a) => {
      const row = demo.lessons.find((l) => l.id === a.p_lesson_id);
      if (row) row.status = String(a.p_status);
      return null;
    },
    set_drive_skills: (a) => {
      const drive = (t.drives as Row[]).find((row) => row.id === a.p_drive_id);
      if (!drive) throw new Error("Not allowed");
      if (drive.status === "signed" || drive.status === "voided" || drive.locked_at) {
        throw new Error("This drive is signed and locked");
      }
      const ids = Array.isArray(a.p_skill_ids) ? (a.p_skill_ids as string[]) : [];
      const catalog = t.skill_catalog as Row[];
      const hides = new Set((t.skill_hides as Row[]).filter((row) => row.school_id === drive.school_id).map((row) => row.skill_id));
      for (const id of ids) {
        const skill = catalog.find((row) => row.id === id && row.active !== false);
        const visible = Boolean(skill) && (skill?.school_id == null ? !hides.has(id) : skill?.school_id === drive.school_id);
        if (!visible) throw new Error("Unknown skill");
      }
      const table = t.drive_skills as Row[];
      const keep = table.filter((row) => row.drive_id !== a.p_drive_id);
      table.length = 0;
      table.push(...keep, ...ids.map((id) => ({ drive_id: a.p_drive_id, skill_id: id, added_by: demo.me })));
      return null;
    },
    student_skill_progress: (a) => {
      const student = (t.students as Row[]).find((row) => row.id === a.p_student_id);
      const schoolId = student?.school_id ?? null;
      const hides = new Set((t.skill_hides as Row[]).filter((row) => row.school_id === schoolId).map((row) => String(row.skill_id)));
      const drives = (t.drives as Row[]).filter(
        (row) => row.student_id === a.p_student_id && (row.status === "pending" || row.status === "signed"),
      );
      const driveIds = new Set(drives.map((row) => row.id));
      return (t.skill_catalog as Row[])
        .filter((skill) => {
          if (skill.active === false) return false;
          if (skill.school_id == null) return !hides.has(String(skill.id));
          return skill.school_id === schoolId;
        })
        .sort((left, right) => Number(left.sort) - Number(right.sort) || String(left.label).localeCompare(String(right.label)))
        .map((skill) => {
          const hits = (t.drive_skills as Row[]).filter((row) => row.skill_id === skill.id && driveIds.has(row.drive_id));
          const dates = hits
            .map((row) => {
              const drive = drives.find((item) => item.id === row.drive_id);
              const raw = drive?.local_date ?? drive?.started_at;
              return typeof raw === "string" ? raw.slice(0, 10) : null;
            })
            .filter((value) => typeof value === "string")
            .sort();
          return {
            skill_id: skill.id,
            label: skill.label,
            sort: skill.sort,
            times_practiced: hits.length,
            last_practiced: dates.at(-1) ?? null,
          };
        });
    },
    reassign_lesson: (a) => {
      const row = demo.lessons.find((l) => l.id === a.p_lesson_id);
      if (row) {
        row.instructor_id = String(a.p_instructor_id);
        row.car_id = (a.p_car_id as string | null | undefined) ?? null;
      }
      return null;
    },
    qbo_sync_status: () => [],
    invoice_money_totals: (a) => {
      const invoices = (t.invoices as Row[]).filter(
        (i) => i.school_id === a.p_school_id && ["open", "partially_paid"].includes(String(i.status)),
      );
      const payments = (t.payments as Row[]).filter(
        (p) =>
          p.school_id === a.p_school_id &&
          String(p.received_on) >= String(a.p_month_start) &&
          String(p.received_on) <= String(a.p_month_end),
      );
      return [
        {
          outstanding_cents: invoices.reduce((s, i) => s + Number(i.balance_cents), 0),
          collected_cents: payments.reduce((s, p) => s + Number(p.amount_cents), 0),
        },
      ];
    },
    instructor_pay_total_cents: (a) =>
      (rpcs.compute_instructor_pay_cents(a) as { amount_cents: number }[]).reduce((s, r) => s + r.amount_cents, 0),
    compute_instructor_pay_cents: (a) => {
      const taught = demo.lessons.filter(
        (l) =>
          l.status === "taught" &&
          String(l.start_at).slice(0, 10) >= String(a.p_period_start) &&
          String(l.start_at).slice(0, 10) <= String(a.p_period_end),
      );
      const by: Record<string, number> = {};
      for (const l of taught) {
        const hrs = (new Date(String(l.end_at)).getTime() - new Date(String(l.start_at)).getTime()) / 3600000;
        by[String(l.instructor_id)] = (by[String(l.instructor_id)] ?? 0) + hrs;
      }
      return Object.entries(by).map(([instructor_id, hours]) => {
        const rate = demoRateCents(instructor_id) ?? 0;
        return {
          instructor_id,
          hours: Math.round(hours * 100) / 100,
          rate_cents: rate,
          amount_cents: Math.round(hours * rate),
        };
      });
    },
    request_slot: () => `res-${Date.now()}`,
    create_school: () => demo.school,
    add_car: (a) => {
      const id = `car-${Date.now()}`;
      (t.cars as Row[]).push({
        id,
        school_id: a.p_school_id,
        name: a.p_name,
        plate: a.p_plate,
        color: a.p_color,
        model: a.p_model,
        dual_control: true,
        assigned_user_id: a.p_assigned_user_id,
        active: true,
      });
      return id;
    },
    invite_to_school: (a) => {
      (t.school_invites as Row[]).push({
        id: Date.now(),
        school_id: a.p_school_id,
        email: a.p_email,
        role: a.p_role,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
        accepted_at: null,
      });
      return null;
    },
    revoke_invite: (a) => {
      const rows = t.school_invites as Row[];
      const at = rows.findIndex((r) => r.id === a.p_invite_id);
      if (at >= 0) rows.splice(at, 1);
      return null;
    },
    member_hourly_rate_cents: (a) => demoRateCents(String(a.p_user_id)),
    update_car_compliance: (a) => {
      const car = (t.cars as Row[]).find((c) => c.id === a.p_car_id);
      if (car) Object.assign(car, a.p_patch as Row);
      return null;
    },
    update_lot_coords: (a) => {
      const lot = (t.lots as Row[]).find((l) => l.id === a.p_lot_id);
      if (lot) Object.assign(lot, { lat: a.p_lat, lng: a.p_lng });
      return null;
    },
    add_lot: (a) => {
      const id = `lot-${Date.now()}`;
      (t.lots as Row[]).push({ id, school_id: a.p_school_id, name: a.p_name, lat: null, lng: null, is_default: !!a.p_is_default });
      return id;
    },
    add_slot_template: (a) => {
      const id = `tpl-${Date.now()}`;
      (t.slot_templates as Row[]).push({
        id,
        school_id: a.p_school_id,
        instructor_id: a.p_instructor_id,
        car_id: a.p_car_id,
        name: a.p_name,
        kind: a.p_kind,
        duration_minutes: a.p_duration_minutes,
        travel_before_minutes: a.p_travel_before_minutes,
        travel_after_minutes: a.p_travel_after_minutes,
        days: a.p_days,
        window_start: a.p_window_start,
        window_end: a.p_window_end,
        meet: a.p_meet,
        min_notice_hours: a.p_min_notice_hours,
        max_advance_days: a.p_max_advance_days,
        note: a.p_note,
        active: true,
      });
      return id;
    },
    book_lesson: (a) => {
      const id = `l-${Date.now()}`;
      demo.lessons.push({
        id,
        school_id: String(a.p_school_id),
        student_id: String(a.p_student_id),
        instructor_id: String(a.p_instructor_id),
        car_id: (a.p_car_id as string | null) ?? null,
        start_at: String(a.p_start),
        end_at: String(a.p_end),
        kind: String(a.p_kind ?? "btw"),
        status: "booked",
        name: "",
        meet: String(a.p_meet ?? "lot"),
        topic: "",
      } as (typeof demo.lessons)[number]);
      return id;
    },
    record_invoice_payment: (a) => {
      const cents = Number(a.p_amount_cents);
      const invoice = (t.invoices as Row[]).find((i) => i.id === a.p_invoice_id);
      if (invoice) {
        const left = Math.max(0, Number(invoice.balance_cents) - cents);
        invoice.balance_cents = left;
        invoice.status = left === 0 ? "paid" : "partially_paid";
      }
      const id = `pay-${Date.now()}`;
      (t.payments as Row[]).push({
        id,
        school_id: a.p_school_id,
        invoice_id: a.p_invoice_id,
        amount_cents: cents,
        received_on: new Date().toISOString().slice(0, 10),
      });
      return id;
    },
    add_block: (a) => {
      const id = `l-block-${Date.now()}`;
      demo.lessons.push({
        id,
        school_id: String(a.p_school_id),
        student_id: null,
        instructor_id: String(a.p_instructor_id),
        car_id: null,
        start_at: String(a.p_start),
        end_at: String(a.p_end),
        kind: "blocked",
        status: "booked",
        name: String(a.p_name ?? ""),
        meet: "lot",
        topic: "",
      } as (typeof demo.lessons)[number]);
      return id;
    },
    accept_reservation: (a) => {
      const r = (t.reservations as Row[]).find((x) => x.id === a.p_reservation_id);
      if (r) r.status = "accepted";
      return `l-${Date.now()}`;
    },
    decline_reservation: (a) => {
      const r = (t.reservations as Row[]).find((x) => x.id === a.p_reservation_id);
      if (r) {
        r.status = "declined";
        r.decline_reason = a.p_reason;
      }
      return null;
    },
    sign_drive: (a) => setDriveStatus(a.p_drive_id, "signed", a.p_method === "family_account" ? "practice" : "lesson"),
    reject_drive: (a) => setDriveStatus(a.p_drive_id, "rejected"),
    void_drive: (a) => setDriveStatus(a.p_drive_id, "voided"),
    remind_family: (a) => {
      const drive = (t.drives as Row[]).find((d) => d.id === a.p_drive_id && d.status === "pending" && d.kind === "practice");
      if (!drive) throw new Error("Only a drive waiting for a signature can be reminded.");
      return 1;
    },
    attention_items: (a) => {
      const rows = demoAttentionRows();
      const limit = Math.min(200, Math.max(1, Number(a.p_limit ?? 50)));
      return rows.slice(0, limit);
    },
    desk_search: (a) => {
      const q = String(a.p_q ?? "")
        .trim()
        .toLowerCase();
      if (q.length < 2) return [];
      const has = (...v: unknown[]) =>
        v.some((x) =>
          String(x ?? "")
            .toLowerCase()
            .includes(q),
        );
      const students = (t.students as Row[])
        .filter((s) => has(`${s.first_name} ${s.last_name}`, s.join_code))
        .map((s) => ({ kind: "student", id: s.id, title: `${s.first_name} ${s.last_name}`, subtitle: s.join_code, score: 1 }));
      const staff = (t.profiles as Row[])
        .filter((p) => has(p.full_name))
        .map((p) => ({
          kind: "staff",
          id: p.id,
          title: p.full_name,
          subtitle: (t.school_members as Row[]).find((m) => m.user_id === p.id)?.role ?? "",
          score: 1,
        }));
      const cars = (t.cars as Row[])
        .filter((c) => has(c.name, c.plate))
        .map((c) => ({ kind: "car", id: c.id, title: c.name, subtitle: c.plate, score: 1 }));
      return [...students, ...staff, ...cars].slice(0, Number(a.p_limit ?? 20));
    },
    attention_counts: () => {
      const rows = demoAttentionRows();
      return ATTENTION_KIND_ORDER.map((kind) => ({ kind, total: rows.filter((row) => row.kind === kind).length }));
    },
  };
  const ok = (data: unknown) => Promise.resolve({ data, error: null });
  const session = { access_token: "demo", user: { id: demo.me, email: "owner@example.com" } };
  const client = {
    from: (table: string) => {
      if (table === "lessons") return new Query(demo.lessons as unknown as Row[]);
      if (table === "drive_skills") {
        const catalog = t.skill_catalog as Row[];
        const rows = (t.drive_skills as Row[]).map((row) => ({
          ...row,
          skill_catalog: catalog.find((skill) => skill.id === row.skill_id) ?? null,
        }));
        return new Query(rows);
      }
      if (table === "package_catalog_desk") return new Query(t.package_catalog);
      if (table === "students" && familyLinks().length) return new Query((t.students as Row[]).map(withSchool));
      if (table !== "school_members") return new Query(t[table] ?? []);
      const over = demoRoleOverride();
      if (over.role === "family") return new Query([]);
      const rows = t.school_members.map(withSchool).map((row) => {
        if (!over.role || row.user_id !== demo.me) return row;
        const access = { ...(row.access as Record<string, boolean>) };
        if (over.pay) access.pay = true;
        return { ...row, role: over.role, access };
      });
      return new Query(rows);
    },
    rpc: (name: string, args: Row = {}) => ok(rpcs[name] ? rpcs[name](args) : { status: "ok" }),
    functions: {
      invoke: (name: string, opts?: { body?: { address?: string } }) => {
        if (name === "geocode") {
          const address = opts?.body?.address?.trim() ?? "";
          const results = address ? [{ lat: 41.8781, lng: -87.6298, label: address }] : [];
          return Promise.resolve({ data: { results }, error: null });
        }
        return Promise.resolve({ data: null, error: { name: "FunctionsHttpError", message: "Not found", context: { status: 404 } } });
      },
    },
    auth: {
      // ?signedout in the URL shows the sign-in screen in demo mode
      getSession: () => {
        if (typeof location !== "undefined" && location.search.includes("signedout")) return ok({ session: null });
        const id = demoRoleOverride().role === "instructor" ? "u-2" : demo.me;
        return ok({ session: { ...session, user: { ...session.user, id } } });
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: () => ok({ session }),
      signUp: () => ok({ session: null, user: null }),
      resetPasswordForEmail: () => ok({}),
      updateUser: () => ok({ user: session.user }),
      signOut: () => ok({}),
    },
  };
  return client as unknown as SupabaseClient<Database>;
}
