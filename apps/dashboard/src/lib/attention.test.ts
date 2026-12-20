import { describe, expect, it } from "vitest";
import {
  ATTENTION_GROUP_AFTER,
  ATTENTION_KINDS,
  ATTENTION_REFRESH_MS,
  ATTENTION_TODAY_LIMIT,
  attentionAction,
  attentionActionKey,
  attentionItemsFromRows,
  attentionLabelKey,
  attentionRoute,
  attentionRowRoute,
  attentionText,
  attentionTotal,
  capAttention,
  compareAttention,
  countOf,
  presentAttention,
  signOffCount,
  sortAttention,
  type AttentionItem,
  type AttentionKind,
} from "./attention";

function item(kind: AttentionKind, entityId: string, happenedAt: string, args: Record<string, unknown> = {}): AttentionItem {
  return {
    id: `${kind}:${entityId}`,
    kind,
    entity: "rows",
    entityId,
    args,
    happenedAt,
    severity: "medium",
  };
}

const ROUTES: Record<AttentionKind, { id: string; href: string; action: string }> = {
  car_due: { id: "car-1", href: "/school/fleet?car=car-1", action: "update" },
  drive_waiting_family: { id: "d-fam", href: "/sign-offs?drive=d-fam", action: "open" },
  drive_waiting_school: { id: "d-school", href: "/sign-offs?drive=d-school", action: "sign" },
  invoice_overdue: { id: "inv-1", href: "/money/invoices?invoice=inv-1", action: "open" },
  lesson_no_car: { id: "l-nocar", href: "/?panel=lesson&lesson=l-nocar", action: "assign" },
  lesson_unmarked: { id: "l-open", href: "/?panel=lesson&lesson=l-open", action: "mark" },
  request_new: { id: "res-1", href: "/schedule?tab=requests&request=res-1", action: "review" },
  staff_license_expiring: { id: "u-3", href: "/school/staff?member=u-3", action: "update" },
  student_milestone: { id: "s-3", href: "/students/s-3", action: "openStudent" },
};

describe("attention rows", () => {
  it("sorts newest first, then kind, then id", () => {
    const rows = [
      item("student_milestone", "b", "2026-12-17T12:00:00Z"),
      item("car_due", "b", "2026-12-17T12:00:00Z"),
      item("car_due", "a", "2026-12-17T12:00:00Z"),
      item("request_new", "z", "2026-12-17T15:00:00Z"),
      item("invoice_overdue", "m", "2026-12-17T15:00:00.000Z"),
    ];
    expect(sortAttention(rows).map((row) => row.id)).toEqual([
      "invoice_overdue:m",
      "request_new:z",
      "car_due:a",
      "car_due:b",
      "student_milestone:b",
    ]);
    expect(compareAttention(rows[1], rows[2])).toBeGreaterThan(0);
  });

  it("treats the same instant with a timezone suffix as one time", () => {
    const z = item("car_due", "a", "2026-12-17T12:00:00Z");
    const offset = item("car_due", "b", "2026-12-17T07:00:00-05:00");
    expect(sortAttention([offset, z]).map((row) => row.entityId)).toEqual(["a", "b"]);
  });

  it("skips a kind this build does not know", () => {
    const parsed = attentionItemsFromRows([
      {
        kind: "drive_waiting_school",
        entity: "drives",
        entity_id: "d-1",
        args: { first_name: "Ava" },
        happened_at: "2026-12-17T12:00:00Z",
        severity: "high",
      },
      { kind: "future_kind", entity: "x", entity_id: "x-1", args: {}, happened_at: "2026-12-17T12:00:00Z", severity: "high" },
      { kind: "car_due", entity_id: "", args: {}, happened_at: "2026-12-17T12:00:00Z" },
    ]);
    expect(parsed.map((row) => row.id)).toEqual(["drive_waiting_school:d-1"]);
    expect(parsed[0]?.severity).toBe("high");
  });

  it("maps every kind to a route, an action, and a label key", () => {
    expect(ATTENTION_KINDS).toHaveLength(9);
    for (const kind of ATTENTION_KINDS) {
      const spec = ROUTES[kind];
      const row = item(kind, spec.id, "2026-12-17T12:00:00Z", { first_name: "Ava", last_name: "Brooks", doc_number: "INV-1" });
      expect(attentionRoute(row), kind).toBe(spec.href);
      expect(attentionAction(kind), kind).toBe(spec.action);
      expect(attentionActionKey[attentionAction(kind)]).toMatch(/^attention\.action\./);
      expect(attentionLabelKey[kind]).toMatch(/^attention\.label\./);
      expect(attentionText({ ...row, count: 1, grouped: false }).length).toBeGreaterThan(0);
    }
  });

  it("groups a student's drives only after more than three", () => {
    const drives = [1, 2, 3, 4].map((n) =>
      item("drive_waiting_school", `d-${n}`, `2026-12-17T1${n}:00:00Z`, { student_id: "s-1", first_name: "Ava", last_name: "Brooks" }),
    );
    const oneMore = item("drive_waiting_school", "d-9", "2026-12-17T18:00:00Z", {
      student_id: "s-2",
      first_name: "Liam",
      last_name: "Dawson",
    });
    const rows = presentAttention([...drives, oneMore]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ entityId: "d-9", grouped: false, count: 1 });
    expect(rows[1]).toMatchObject({ grouped: true, count: 4 });
    expect(attentionRowRoute(rows[1])).toBe("/sign-offs?student=s-1");
    expect(attentionText(rows[1])).toMatch(/4/);
    const under = presentAttention(drives.slice(0, ATTENTION_GROUP_AFTER));
    expect(under.every((row) => !row.grouped)).toBe(true);
  });

  it("caps Today at 8 and keeps the rest for See all", () => {
    const rows = presentAttention(ATTENTION_KINDS.map((kind, index) => item(kind, `id-${index}`, `2026-12-17T1${index}:00:00Z`)));
    const extra = item("car_due", "later", "2026-12-16T00:00:00Z");
    const capped = capAttention(presentAttention([...rows, extra]), ATTENTION_TODAY_LIMIT);
    expect(capped.shown).toHaveLength(8);
    expect(capped.hidden).toBe(2);
  });

  it("reads the bell total and the sign-off badge from one count list", () => {
    const counts = ATTENTION_KINDS.map((kind) => ({
      kind,
      total: kind === "drive_waiting_school" ? 4 : kind === "invoice_overdue" ? 2 : 0,
    }));
    expect(signOffCount(counts)).toBe(4);
    expect(countOf(counts, "invoice_overdue")).toBe(2);
    expect(attentionTotal(counts)).toBe(6);
    expect(signOffCount(counts)).toBe(countOf(counts, "drive_waiting_school"));
    expect(ATTENTION_REFRESH_MS).toBe(60_000);
  });
});
