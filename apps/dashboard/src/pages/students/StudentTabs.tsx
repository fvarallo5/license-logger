import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  allStudentDrives,
  createFamilyInvite,
  friendly,
  listStudentChecklist,
  studentSkillProgress,
  profileNames,
  ruleProgress,
  setChecklistItem,
  stateResources,
  studentBilling,
  studentFamily,
  studentLessons,
  upsertChecklistItem,
} from "../../lib/api";
import { fmtDateTime, hrs } from "../../lib/format";
import { driveKindLabel, label, lessonKindLabel } from "../../lib/labels";
import { formatCents } from "../../lib/money";
import { supabase } from "../../lib/supabase";
import { formatDate, formatTime } from "../../lib/time";
import type { Requirement, Student } from "../../lib/types";
import { useLoad, type Loaded } from "../../lib/useLoad";
import { t } from "../../l10n";
import { DataTable, type DataColumn } from "../../components/kit/DataTable";
import { EmptyState } from "../../components/kit/EmptyState";
import { ErrorState } from "../../components/kit/ErrorState";
import { FilterChips } from "../../components/kit/FilterChips";
import { InfoTip } from "../../components/kit/InfoTip";
import { LoadingState } from "../../components/kit/LoadingState";
import { ProgressBar } from "../../components/kit/ProgressBar";
import { StatusPill } from "../../components/kit/StatusPill";
import { Toolbar } from "../../components/kit/Toolbar";
import { Badge, Card } from "../../components/ui";
import { SkillPills } from "../../components/SkillPicker";
import { skillLabel } from "../../lib/skills";
import type { ExportKind } from "./useExport";

/** A date column (no time of day) shown in the school's zone without sliding a day. */
export const dayOnly = (date: string | null | undefined, zone: string) => (date ? formatDate(`${date}T12:00:00Z`, zone) : "—");

/** Loading, Error and Empty in one place so every tab handles all three the same way. */
function Async<T>({
  load,
  empty,
  children,
}: {
  load: Loaded<T>;
  /** Return the empty message node when there is nothing to show. */
  empty?: (data: T) => ReactNode | null;
  children: (data: T) => ReactNode;
}) {
  if (load.error) return <ErrorState message={load.error} onRetry={load.reload} />;
  if (load.loading || load.data === null) return <LoadingState />;
  const none = empty?.(load.data) ?? null;
  return <>{none ?? children(load.data)}</>;
}

function ReqRow({ r }: { r: Requirement }) {
  return (
    <div className="req-row">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong>{r.label ?? r.key}</strong>
        <span>
          {hrs(r.credited_minutes)} / {hrs(r.required_minutes)} {r.met ? <Badge tone="ok">{t("student.progress.label.met")}</Badge> : null}
          {r.pending_minutes ? (
            <span className="muted"> {t("student.progress.hint.pending", { hours: hrs(r.pending_minutes) })}</span>
          ) : null}
        </span>
      </div>
      <ProgressBar have={(r.credited_minutes ?? 0) / 60} need={(r.required_minutes ?? 0) / 60} unit="h" label={r.label} />
    </div>
  );
}

function ProgressCard({ studentId }: { studentId: string }) {
  const load = useLoad(() => ruleProgress(supabase, studentId), studentId);
  const d = load.data;
  return (
    <Card
      title={t("student.progress.title.rules")}
      count={d?.rule ? d.rule.label : undefined}
      actions={
        d &&
        (d.all_met ? (
          <Badge tone="ok">{t("student.progress.label.ready")}</Badge>
        ) : (
          <Badge tone="warn">{t("student.progress.label.inProgress")}</Badge>
        ))
      }
    >
      <Async
        load={load}
        empty={(data) =>
          data.rule ? null : <EmptyState title={t("student.progress.title.empty")}>{t("student.progress.hint.empty")}</EmptyState>
        }
      >
        {(data) => (
          <>
            {data.rule && data.rule.status !== "active" ? (
              <div className="alert warn">{t("student.progress.hint.ruleStatus", { status: label("ruleStatus", data.rule.status) })}</div>
            ) : null}
            {data.requirements.map((r, i) => (
              <ReqRow key={r.key ?? i} r={r} />
            ))}
            {data.stages.map((s) => (
              <div key={s.key} className="req-stage">
                <div className="row">
                  <strong>{s.label}</strong>
                  {s.met && <Badge tone="ok">{t("student.progress.label.met")}</Badge>}
                </div>
                {s.requirements.map((r, i) => (
                  <ReqRow key={r.key ?? i} r={r} />
                ))}
              </div>
            ))}
            {data.still_needed.length > 0 && (
              <div className="alert">
                <strong>{t("student.progress.label.stillNeeded")}</strong> {data.still_needed.join(" · ")}
              </div>
            )}
            {data.paperwork?.form_name && (
              <div className="muted">
                {t("student.progress.hint.form", { name: data.paperwork.form_name, number: data.paperwork.form_number ?? "" })}
              </div>
            )}
          </>
        )}
      </Async>
    </Card>
  );
}

function skillSource(source: string): string {
  if (source === "school") return t("student.skills.label.school");
  if (source === "instructor") return t("student.skills.label.instructor");
  return t("kit.status.unknown");
}

function PracticedCard({ studentId, zone }: { studentId: string; zone: string }) {
  const load = useLoad(() => studentSkillProgress(supabase, studentId), studentId);
  return (
    <Card title={t("student.practiced.title.card")}>
      <Async load={load} empty={(rows) => (rows.length ? null : <EmptyState title={t("student.practiced.title.card")} />)}>
        {(rows) => (
          <ul className="skill-progress">
            {rows.map((row) => {
              const practiced = row.times_practiced > 0;
              return (
                <li key={row.skill_id} className={practiced ? "skill-progress-row" : "skill-progress-row is-idle"}>
                  <span>{skillLabel(row.label)}</span>
                  <span>
                    {practiced
                      ? row.times_practiced === 1
                        ? t("student.practiced.hint.once", { date: dayOnly(row.last_practiced?.slice(0, 10), zone) })
                        : t("student.practiced.hint.many", {
                            count: row.times_practiced,
                            date: dayOnly(row.last_practiced?.slice(0, 10), zone),
                          })
                      : t("student.practiced.hint.none")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Async>
    </Card>
  );
}

function SkillsCard({ studentId }: { studentId: string }) {
  const fetchRows = useCallback(() => listStudentChecklist(supabase, studentId), [studentId]);
  const load = useLoad(fetchRows, studentId);
  const [skill, setSkill] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function toggle(key: string, done: boolean) {
    try {
      await setChecklistItem(supabase, studentId, key, done);
      load.reload();
    } catch (e) {
      setErr(friendly(e));
    }
  }
  async function add() {
    if (!skill.trim()) return;
    const key = skill
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .slice(0, 40);
    try {
      await upsertChecklistItem(supabase, { studentId, itemKey: key || `skill_${Date.now()}`, label: skill.trim() });
      setSkill("");
      load.reload();
    } catch (e) {
      setErr(friendly(e));
    }
  }
  const rows = load.data;
  return (
    <Card title={t("student.skills.title.card")} count={rows ? `${rows.filter((r) => r.done).length}/${rows.length}` : undefined}>
      {err ? <ErrorState message={err} onRetry={() => setErr(null)} /> : null}
      <Async
        load={load}
        empty={(data) =>
          data.length ? null : <EmptyState title={t("student.skills.title.empty")}>{t("student.skills.hint.empty")}</EmptyState>
        }
      >
        {(data) => (
          <ul className="skills-list">
            {data.map((r) => (
              <li key={r.item_key}>
                <label className="row">
                  <input type="checkbox" checked={r.done} onChange={(e) => void toggle(r.item_key, e.target.checked)} />
                  <span>{r.label}</span>
                  <span className="muted">{skillSource(r.source)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Async>
      <div className="row" style={{ marginTop: "0.75rem" }}>
        <input
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
          placeholder={t("student.skills.hint.placeholder")}
          aria-label={t("student.skills.hint.placeholder")}
        />
        <button className="btn primary" disabled={!skill.trim()} onClick={() => void add()}>
          {t("student.skills.button.add")}
        </button>
      </div>
    </Card>
  );
}

function NextLessonCard({ student, zone }: { student: Student; zone: string }) {
  const load = useLoad(() => studentLessons(supabase, student.school_id ?? "", student.id), student.id);
  return (
    <Card title={t("student.next.title.card")}>
      <Async
        load={load}
        empty={(rows) =>
          upcoming(rows).length ? null : <EmptyState title={t("student.next.title.empty")}>{t("student.next.hint.empty")}</EmptyState>
        }
      >
        {(rows) => {
          const next = upcoming(rows)[0];
          return next ? (
            <p>
              <strong>{formatDate(next.start_at, zone, { weekday: "long", month: "short", day: "numeric" })}</strong>{" "}
              {t("student.next.hint.when", { time: formatTime(next.start_at, zone), kind: lessonKindLabel(next.kind) })}
            </p>
          ) : null;
        }}
      </Async>
    </Card>
  );
}

function upcoming<T extends { start_at: string; status: string }>(rows: readonly T[]): T[] {
  const now = Date.now();
  return rows
    .filter((row) => new Date(row.start_at).getTime() >= now && (row.status === "booked" || row.status === "confirmed"))
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export function OverviewTab({ student, zone }: { student: Student; zone: string }) {
  return (
    <div className="grid2">
      <div>
        <ProgressCard studentId={student.id} />
        <PracticedCard studentId={student.id} zone={zone} />
        <SkillsCard studentId={student.id} />
      </div>
      <div>
        <Card title={t("student.join.title.card")}>
          <div className="kpi mono">{student.join_code}</div>
          <InfoTip>{t("student.join.hint.body")}</InfoTip>
        </Card>
        <NextLessonCard student={student} zone={zone} />
      </div>
    </div>
  );
}

const DRIVE_FILTERS = ["pending", "signed", "rejected"] as const;
type DriveFilter = (typeof DRIVE_FILTERS)[number];
const DRIVE_FILTER_LABELS: Record<DriveFilter, string> = {
  pending: t("student.drives.label.waiting"),
  signed: t("student.drives.label.signed"),
  rejected: t("student.drives.label.rejected"),
};

export function DrivesTab({ studentId, zone }: { studentId: string; zone: string }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("drives");
  const filter = DRIVE_FILTERS.find((id) => id === raw) ?? null;
  const load = useLoad(() => allStudentDrives(supabase, studentId), studentId);
  function toggle(id: string) {
    const next = new URLSearchParams(params);
    if (id === filter) next.delete("drives");
    else next.set("drives", id);
    setParams(next, { replace: true });
  }
  type Row = NonNullable<typeof load.data>[number];
  const columns: DataColumn<Row>[] = [
    { id: "when", header: t("student.drives.column.when"), cell: (r) => fmtDateTime(r.started_at, zone) },
    { id: "type", header: t("student.drives.column.type"), cell: (r) => driveKindLabel(r.kind) },
    { id: "route", header: t("student.drives.column.route"), cell: (r) => `${r.start_label} → ${r.end_label}` },
    { id: "time", header: t("student.drives.column.time"), cell: (r) => hrs(r.duration_minutes) },
    { id: "night", header: t("student.drives.column.night"), cell: (r) => hrs(r.night_minutes) },
    { id: "miles", header: t("student.drives.column.miles"), cell: (r) => Number(r.distance_miles).toFixed(1) },
    { id: "skills", header: t("student.drives.column.skills"), cell: (r) => <SkillPills labels={r.skill_labels} /> },
    { id: "supervisor", header: t("student.drives.column.supervisor"), cell: (r) => r.supervisor_name ?? "—" },
    { id: "status", header: t("student.drives.column.status"), cell: (r) => <StatusPill group="driveStatus" code={r.status} /> },
  ];
  return (
    <Card title={t("student.drives.title.card")}>
      <Toolbar label={t("student.drives.label.filters")}>
        <FilterChips
          label={t("student.drives.label.filters")}
          chips={DRIVE_FILTERS.map((id) => ({ id, label: DRIVE_FILTER_LABELS[id], selected: id === filter }))}
          onToggle={toggle}
        />
      </Toolbar>
      <Async
        load={load}
        empty={(rows) =>
          rows.length ? null : <EmptyState title={t("student.drives.title.empty")}>{t("student.drives.hint.empty")}</EmptyState>
        }
      >
        {(rows) => {
          const shown = filter ? rows.filter((r) => r.status === filter) : rows;
          if (!shown.length) return <EmptyState title={t("student.drives.title.noMatch")}>{t("student.drives.hint.noMatch")}</EmptyState>;
          return (
            <DataTable
              rows={shown}
              columns={columns}
              rowId={(r) => r.id}
              rowName={(r) => fmtDateTime(r.started_at, zone)}
              hideCaption
              caption={t("student.drives.title.card")}
              cardRender={(r) => (
                <div className="roster-card">
                  <strong>{fmtDateTime(r.started_at, zone)}</strong>
                  <span>
                    {r.start_label} → {r.end_label}
                  </span>
                  <span className="muted">
                    {driveKindLabel(r.kind)} · {hrs(r.duration_minutes)} · {Number(r.distance_miles).toFixed(1)}
                  </span>
                  <SkillPills labels={r.skill_labels} />
                  <StatusPill group="driveStatus" code={r.status} />
                </div>
              )}
            />
          );
        }}
      </Async>
    </Card>
  );
}

export function LessonsTab({ student, zone, canBook }: { student: Student; zone: string; canBook: boolean }) {
  const load = useLoad(async () => {
    const rows = await studentLessons(supabase, student.school_id ?? "", student.id);
    const names = await profileNames(supabase, [...new Set(rows.map((row) => row.instructor_id).filter(Boolean))]).catch(
      () => ({}) as Record<string, string>,
    );
    return { rows, names };
  }, student.id);
  type Row = NonNullable<typeof load.data>["rows"][number];
  const book = canBook ? (
    <Link className="btn primary" to="/schedule">
      {t("student.lessons.button.book")}
    </Link>
  ) : null;
  return (
    <Card title={t("student.lessons.title.card")} actions={book}>
      <Async
        load={load}
        empty={(d) =>
          d.rows.length ? null : <EmptyState title={t("student.lessons.title.empty")}>{t("student.lessons.hint.empty")}</EmptyState>
        }
      >
        {(d) => {
          const columns: DataColumn<Row>[] = [
            { id: "when", header: t("student.lessons.column.when"), cell: (r) => fmtDateTime(r.start_at, zone) },
            { id: "type", header: t("student.lessons.column.type"), cell: (r) => lessonKindLabel(r.kind) },
            { id: "instructor", header: t("student.lessons.column.instructor"), cell: (r) => d.names[r.instructor_id] || "—" },
            { id: "status", header: t("student.lessons.column.status"), cell: (r) => <StatusPill group="lessonStatus" code={r.status} /> },
          ];
          return (
            <DataTable
              rows={d.rows}
              columns={columns}
              rowId={(r) => r.id}
              rowName={(r) => fmtDateTime(r.start_at, zone)}
              hideCaption
              caption={t("student.lessons.title.card")}
              cardRender={(r) => (
                <div className="roster-card">
                  <strong>{fmtDateTime(r.start_at, zone)}</strong>
                  <span className="muted">
                    {lessonKindLabel(r.kind)} · {d.names[r.instructor_id] || "—"}
                  </span>
                  <StatusPill group="lessonStatus" code={r.status} />
                </div>
              )}
            />
          );
        }}
      </Async>
    </Card>
  );
}

export function BillingTab({ student, zone }: { student: Student; zone: string }) {
  const load = useLoad(() => studentBilling(supabase, student.school_id ?? "", student.id), student.id);
  type Invoice = NonNullable<typeof load.data>["invoices"][number];
  const columns: DataColumn<Invoice>[] = [
    { id: "invoice", header: t("student.billing.column.invoice"), cell: (r) => r.doc_number ?? "—" },
    { id: "date", header: t("student.billing.column.date"), cell: (r) => dayOnly(r.txn_date, zone) },
    { id: "status", header: t("student.billing.column.status"), cell: (r) => <StatusPill group="invoiceStatus" code={r.status} /> },
    { id: "total", header: t("student.billing.column.total"), cell: (r) => formatCents(r.total_cents) },
    { id: "balance", header: t("student.billing.column.balance"), cell: (r) => formatCents(r.balance_cents) },
  ];
  return (
    <>
      <Card title={t("student.billing.title.package")}>
        <Async
          load={load}
          empty={(d) =>
            d.packages.length ? null : (
              <EmptyState title={t("student.billing.title.noPackage")}>{t("student.billing.hint.noPackage")}</EmptyState>
            )
          }
        >
          {(d) => (
            <ul className="plain-list">
              {d.packages.map((p) => (
                <li key={p.id}>
                  <ProgressBar
                    have={Number(p.hours_total) - Number(p.hours_left)}
                    need={Number(p.hours_total)}
                    unit="h"
                    label={t("student.billing.label.package")}
                  />
                  <span className="muted">
                    {t("student.billing.hint.hoursLeft", { left: Number(p.hours_left), total: Number(p.hours_total) })} ·{" "}
                    <StatusPill group="packageStatus" code={p.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Async>
      </Card>
      <Card title={t("student.billing.title.invoices")}>
        <Async
          load={load}
          empty={(d) =>
            d.invoices.length ? null : (
              <EmptyState title={t("student.billing.title.noInvoices")}>{t("student.billing.hint.noInvoices")}</EmptyState>
            )
          }
        >
          {(d) => (
            <DataTable
              rows={d.invoices}
              columns={columns}
              rowId={(r) => r.id}
              rowName={(r) => r.doc_number ?? dayOnly(r.txn_date, zone)}
              hideCaption
              caption={t("student.billing.title.invoices")}
              cardRender={(r) => (
                <div className="roster-card">
                  <strong>{r.doc_number ?? "—"}</strong>
                  <span>
                    {t("student.billing.hint.owing", { balance: formatCents(r.balance_cents), total: formatCents(r.total_cents) })}
                  </span>
                  <StatusPill group="invoiceStatus" code={r.status} />
                </div>
              )}
            />
          )}
        </Async>
      </Card>
    </>
  );
}

export function FamilyTab({ student, canInvite }: { student: Student; canInvite: boolean }) {
  const load = useLoad(() => studentFamily(supabase, student.school_id ?? "", student.id), student.id);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const made = await createFamilyInvite(supabase, student.id, email);
      setCode(made.code);
      setEmail("");
    } catch (x) {
      setErr(friendly(x));
    } finally {
      setBusy(false);
    }
  }
  type Link = NonNullable<typeof load.data>["links"][number];
  type Supervisor = NonNullable<typeof load.data>["supervisors"][number];
  const linkColumns: DataColumn<Link>[] = [
    { id: "who", header: t("student.family.column.who"), cell: (r) => label("relationship", r.relationship) },
    {
      id: "sign",
      header: t("student.family.column.sign"),
      cell: (r) => (r.can_sign ? t("student.family.label.yes") : t("student.family.label.no")),
    },
    { id: "status", header: t("student.family.column.status"), cell: (r) => <StatusPill group="familyLinkStatus" code={r.status} /> },
  ];
  const supervisorColumns: DataColumn<Supervisor>[] = [
    { id: "name", header: t("student.family.column.name"), cell: (r) => r.name },
    { id: "relationship", header: t("student.family.column.relationship"), cell: (r) => label("relationship", r.relationship) },
    {
      id: "sign",
      header: t("student.family.column.sign"),
      cell: (r) => (r.can_sign ? t("student.family.label.yes") : t("student.family.label.no")),
    },
    {
      id: "active",
      header: t("student.family.column.active"),
      cell: (r) => (r.active ? t("student.family.label.yes") : t("student.family.label.no")),
    },
  ];
  return (
    <>
      <Card title={t("student.family.title.linked")}>
        <Async
          load={load}
          empty={(d) =>
            d.links.length ? null : <EmptyState title={t("student.family.title.noLinked")}>{t("student.family.hint.noLinked")}</EmptyState>
          }
        >
          {(d) => (
            <DataTable
              rows={d.links}
              columns={linkColumns}
              rowId={(r) => r.id}
              rowName={(r) => label("relationship", r.relationship)}
              hideCaption
              caption={t("student.family.title.linked")}
              cardRender={(r) => (
                <div className="roster-card">
                  <strong>{label("relationship", r.relationship)}</strong>
                  <StatusPill group="familyLinkStatus" code={r.status} />
                </div>
              )}
            />
          )}
        </Async>
        {canInvite ? (
          <form className="row" onSubmit={(e) => void invite(e)} style={{ marginTop: "0.75rem" }}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("student.family.hint.emailPlaceholder")}
              aria-label={t("student.family.hint.emailPlaceholder")}
            />
            <button className="btn primary" disabled={busy}>
              {busy ? t("student.family.button.busy") : t("student.family.button.invite")}
            </button>
          </form>
        ) : null}
        {err ? <ErrorState message={err} onRetry={() => setErr(null)} /> : null}
        {code ? (
          <div className="alert ok" role="status">
            {t("student.family.hint.code")} <span className="mono">{code}</span>
          </div>
        ) : null}
      </Card>
      <Card title={t("student.family.title.supervisors")}>
        <Async
          load={load}
          empty={(d) =>
            d.supervisors.length ? null : (
              <EmptyState title={t("student.family.title.noSupervisors")}>{t("student.family.hint.noSupervisors")}</EmptyState>
            )
          }
        >
          {(d) => (
            <DataTable
              rows={d.supervisors}
              columns={supervisorColumns}
              rowId={(r) => r.id}
              rowName={(r) => r.name}
              hideCaption
              caption={t("student.family.title.supervisors")}
              cardRender={(r) => (
                <div className="roster-card">
                  <strong>{r.name}</strong>
                  <span className="muted">{label("relationship", r.relationship)}</span>
                </div>
              )}
            />
          )}
        </Async>
      </Card>
    </>
  );
}

function ResourcesCard({ state, permitOn }: { state: string; permitOn: string | null }) {
  const load = useLoad(() => stateResources(supabase, state, permitOn), `${state}|${permitOn ?? ""}`);
  return (
    <Card title={t("student.resources.title.card", { state })}>
      <Async
        load={load}
        empty={(d) => {
          const links = (d.links as unknown[] | undefined) ?? [];
          const checklist = (d.checklist as unknown[] | undefined) ?? [];
          return links.length || checklist.length ? null : (
            <EmptyState title={t("student.resources.title.empty")}>{t("student.resources.hint.empty")}</EmptyState>
          );
        }}
      >
        {(d) => {
          const links = (d.links as { kind: string; url: string; label?: string; status?: string }[] | undefined) ?? [];
          const checklist = (d.checklist as { step: number; text: string }[] | undefined) ?? [];
          return (
            <>
              {checklist.length > 0 && (
                <ol className="plain-ol">
                  {checklist.map((c) => (
                    <li key={c.step}>{c.text}</li>
                  ))}
                </ol>
              )}
              {links.length > 0 && (
                <ul className="plain-ol">
                  {links.map((l) => (
                    <li key={l.kind}>
                      <a href={l.url} target="_blank" rel="noreferrer">
                        {l.label ?? t("kit.status.unknown")}
                      </a>
                      {l.status && l.status !== "ok" ? (
                        <>
                          {" "}
                          <Badge tone="warn">{label("exportStatus", l.status)}</Badge>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Async>
    </Card>
  );
}

export function DocumentsTab({
  student,
  busy,
  onExport,
}: {
  student: Student;
  busy: ExportKind | null;
  onExport: (kind: ExportKind) => void;
}) {
  return (
    <>
      <Card title={t("student.reports.title.card")}>
        <InfoTip>{t("student.reports.hint.body")}</InfoTip>
        <div className="row">
          <button className="btn primary" disabled={busy !== null} onClick={() => onExport("state")}>
            {busy === "state" ? t("student.reports.button.building") : t("student.reports.button.statePdf")}
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => onExport("hours")}>
            {t("student.reports.button.hours")}
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => onExport("csv")}>
            {t("student.reports.button.csv")}
          </button>
        </div>
      </Card>
      <ResourcesCard state={student.state_code} permitOn={student.permit_on} />
    </>
  );
}
