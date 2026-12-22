import { describe, expect, it } from "vitest";
import { daysUntil } from "../lib/due";
import { demo } from "./data";
import { createMockClient, demoRateCents } from "./mockClient";

type Count = { kind: string; total: number };
type PayRow = { instructor_id: string; hours: number; rate_cents: number; amount_cents: number };
type AttentionItem = { kind: string; args: Record<string, unknown> };
type Progress = { requirements: { key: string; credited_minutes: number }[] };

describe("demo review data", () => {
  it("uses each instructor's own hourly cents on Staff and Instructor Pay", async () => {
    expect(demoRateCents("u-2")).toBe(2800);
    expect(demoRateCents("u-3")).toBe(2600);
    expect(demoRateCents(demo.me)).toBeNull();
    const sb = createMockClient();
    const marcus = await sb.rpc("member_hourly_rate_cents", { p_school_id: demo.school, p_user_id: "u-2" });
    const priya = await sb.rpc("member_hourly_rate_cents", { p_school_id: demo.school, p_user_id: "u-3" });
    expect(marcus.data).toBe(2800);
    expect(priya.data).toBe(2600);
    const pay = await sb.rpc("compute_instructor_pay_cents", {
      p_school_id: demo.school,
      p_period_start: "2000-01-01",
      p_period_end: "2100-01-01",
    });
    const rows = (pay.data ?? []) as PayRow[];
    expect(rows.some((row) => row.instructor_id === "u-2" && row.rate_cents === 2800)).toBe(true);
    expect(rows.some((row) => row.instructor_id === "u-3" && row.rate_cents === 2600)).toBe(true);
    for (const row of rows) {
      const rate = demoRateCents(row.instructor_id) ?? 0;
      expect(row.rate_cents).toBe(rate);
      expect(row.amount_cents).toBe(Math.round(row.hours * rate));
    }
  });

  it("keeps invoice cents, drive counts, license days and roster hours in step", async () => {
    const invoice = demo.tables.invoices[0];
    const paid = demo.tables.payments.reduce((sum, row) => sum + Number(row.amount_cents), 0);
    expect(Number(invoice?.total_cents)).toBe(paid + Number(invoice?.balance_cents));
    const sb = createMockClient();
    const counts = ((await sb.rpc("attention_counts", { p_school_id: demo.school })).data ?? []) as Count[];
    const pending = (kind: string) => demo.tables.drives.filter((drive) => drive.status === "pending" && drive.kind === kind).length;
    expect(counts.find((row) => row.kind === "drive_waiting_school")?.total).toBe(pending("lesson"));
    expect(counts.find((row) => row.kind === "drive_waiting_family")?.total).toBe(pending("practice"));
    const items = ((await sb.rpc("attention_items", { p_school_id: demo.school, p_limit: 50 })).data ?? []) as AttentionItem[];
    const license = items.find((row) => row.kind === "staff_license_expiring");
    const member = demo.tables.school_members.find((row) => row.user_id === "u-3");
    expect(license?.args.days_left).toBe(daysUntil(String(member?.license_expires), "America/Chicago"));
    const student = demo.tables.students.find((row) => row.id === "s-1");
    const progress = (await sb.rpc("student_rule_progress", { p_student_id: "s-1" })).data as Progress;
    expect(progress.requirements.find((row) => row.key === "total")?.credited_minutes).toBe(Number(student?.practice_hours) * 60);
    const milestone = items.find((row) => row.kind === "student_milestone");
    const reqs = milestone?.args.requirements as { remaining_minutes: number }[];
    expect(reqs[0]?.remaining_minutes).toBe((Number(student?.hour_goal) - Number(student?.practice_hours)) * 60);
  });
});
