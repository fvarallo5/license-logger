import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  type DriveCursor,
  exportReport,
  getStudent,
  listStudentChecklist,
  releaseStudent,
  ruleProgress,
  setChecklistItem,
  stateResources,
  studentDrivesPage,
  upsertChecklistItem,
} from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool, useSession } from "../session";
import { perms } from "../lib/perms";
import { fmtDate, fmtDateTime, hrs, statusTone } from "../lib/format";
import { driveKindLabel, driveStatusLabel, label } from "../lib/labels";
import { schoolTimeZone } from "../lib/time";
import type { Requirement, RuleProgress, Student } from "../lib/types";
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Pager, Progress } from "../components/ui";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";

function skillSource(source: string): string {
  if (source === "school") return t("student.skills.label.school");
  if (source === "instructor") return t("student.skills.label.instructor");
  return t("kit.status.unknown");
}

export default function StudentDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const p = perms(useSession().current);
  const zone = schoolTimeZone(useSchool().schools);
  const [student, setStudent] = useState<Student | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setState("loading");
    getStudent(supabase, id)
      .then((s) => {
        setStudent(s);
        setState(s ? "ready" : "missing");
      })
      .catch((e: Error) => {
        setErr(e.message);
        setState("error");
      });
  }, [id]);
  useEffect(load, [load]);

  async function release() {
    if (!student || !confirm(t("student.release.hint.confirm", { name: student.first_name }))) return;
    try {
      await releaseStudent(supabase, student.id);
      nav("/students");
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (state === "loading") return <Loading />;
  if (state === "error") return <ErrorBox error={err ?? t("student.detail.error.generic")} onRetry={load} />;
  if (state === "missing" || !student)
    return (
      <Empty>
        {t("student.detail.hint.missing")} <Link to="/students">{t("student.detail.button.back")}</Link>
      </Empty>
    );

  return (
    <>
      <PageHeader
        title={`${student.first_name} ${student.last_name}`}
        desc={
          student.user_id
            ? t("student.page.hint.connected", { state: student.state_code, date: fmtDate(student.permit_on, zone) })
            : t("student.page.hint.offline", { state: student.state_code, date: fmtDate(student.permit_on, zone) })
        }
      >
        <Link className="btn" to="/students">
          ← {t("student.page.button.students")}
        </Link>
        {p.manageStudents && student.user_id && (
          <button className="btn danger" onClick={() => void release()}>
            {t("student.release.button.open")}
          </button>
        )}
      </PageHeader>
      {err && <ErrorBox error={err} />}
      <div className="grid2">
        <div>
          <ProgressCard studentId={student.id} />
          <DrivesCard studentId={student.id} />
        </div>
        <div>
          <Card title={t("student.join.title.card")}>
            <div className="kpi mono">{student.join_code}</div>
            <InfoTip>{t("student.join.hint.body")}</InfoTip>
          </Card>
          <SkillsCard studentId={student.id} />
          <ExportCard studentId={student.id} />
          <ResourcesCard state={student.state_code} permitOn={student.permit_on} />
        </div>
      </div>
    </>
  );
}

function ReqRow({ r }: { r: Requirement }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong>{r.label ?? r.key}</strong>
        <span>
          {hrs(r.credited_minutes)} / {hrs(r.required_minutes)} {r.met ? <Badge tone="ok">{t("student.progress.label.met")}</Badge> : null}
          {r.pending_minutes ? (
            <span className="muted"> {t("student.progress.hint.pending", { hours: hrs(r.pending_minutes) })}</span>
          ) : null}
        </span>
      </div>
      <Progress have={r.credited_minutes ?? 0} need={r.required_minutes ?? 0} label={r.label} />
    </div>
  );
}

function ProgressCard({ studentId }: { studentId: string }) {
  const [d, setD] = useState<RuleProgress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    ruleProgress(supabase, studentId)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [studentId]);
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
      {err ? (
        <ErrorBox error={err} />
      ) : !d ? (
        <Loading />
      ) : !d.rule ? (
        <Empty>{t("student.progress.hint.empty")}</Empty>
      ) : (
        <>
          {d.rule.status !== "active" ? (
            <div className="alert warn">{t("student.progress.hint.ruleStatus", { status: label("ruleStatus", d.rule.status) })}</div>
          ) : null}
          {d.requirements.map((r, i) => (
            <ReqRow key={r.key ?? i} r={r} />
          ))}
          {d.stages.map((s) => (
            <div key={s.key} style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <div className="row">
                <strong>{s.label}</strong>
                {s.met && <Badge tone="ok">{t("student.progress.label.met")}</Badge>}
              </div>
              {s.requirements.map((r, i) => (
                <ReqRow key={r.key ?? i} r={r} />
              ))}
            </div>
          ))}
          {d.still_needed.length > 0 && (
            <div className="alert">
              <strong>{t("student.progress.label.stillNeeded")}</strong> {d.still_needed.join(" · ")}
            </div>
          )}
          {d.paperwork?.form_name && (
            <div className="muted">
              {t("student.progress.hint.form", { name: d.paperwork.form_name, number: d.paperwork.form_number ?? "" })}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function DrivesCard({ studentId }: { studentId: string }) {
  const zone = schoolTimeZone(useSchool().schools);
  const pg = usePaged((c: DriveCursor | null) => studentDrivesPage(supabase, studentId, c), studentId);
  return (
    <Card title={t("student.drives.title.card")}>
      {pg.error ? (
        <ErrorBox error={pg.error} onRetry={pg.reload} />
      ) : pg.loading ? (
        <Loading />
      ) : !pg.rows.length ? (
        <Empty>{t("student.drives.hint.empty")}</Empty>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="t">
            <thead>
              <tr>
                <th>{t("student.drives.column.when")}</th>
                <th>{t("student.drives.column.type")}</th>
                <th>{t("student.drives.column.route")}</th>
                <th>{t("student.drives.column.time")}</th>
                <th>{t("student.drives.column.night")}</th>
                <th>{t("student.drives.column.miles")}</th>
                <th>{t("student.drives.column.supervisor")}</th>
                <th>{t("student.drives.column.status")}</th>
              </tr>
            </thead>
            <tbody>
              {pg.rows.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDateTime(r.started_at, zone)}</td>
                  <td>{driveKindLabel(r.kind)}</td>
                  <td>
                    {r.start_label} → {r.end_label}
                  </td>
                  <td className="num">{hrs(r.duration_minutes)}</td>
                  <td className="num">{hrs(r.night_minutes)}</td>
                  <td className="num">{Number(r.distance_miles).toFixed(1)}</td>
                  <td>{r.supervisor_name ?? "—"}</td>
                  <td>
                    <Badge tone={statusTone(r.status)}>{driveStatusLabel(r.status)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...pg} />
    </Card>
  );
}

function SkillsCard({ studentId }: { studentId: string }) {
  const [rows, setRows] = useState<{ student_id: string; item_key: string; label: string; done: boolean; source: string }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [skill, setSkill] = useState("");
  const load = useCallback(async () => {
    try {
      setRows(await listStudentChecklist(supabase, studentId));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
      setRows([]);
    }
  }, [studentId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function toggle(key: string, done: boolean) {
    await setChecklistItem(supabase, studentId, key, done);
    await load();
  }
  async function add() {
    if (!skill.trim()) return;
    const key = skill
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .slice(0, 40);
    await upsertChecklistItem(supabase, { studentId, itemKey: key || `skill_${Date.now()}`, label: skill.trim() });
    setSkill("");
    await load();
  }
  return (
    <Card title={t("student.skills.title.card")} count={rows ? `${rows.filter((r) => r.done).length}/${rows.length}` : undefined}>
      {err && <ErrorBox error={err} onRetry={load} />}
      {rows === null ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>{t("student.skills.hint.empty")}</Empty>
      ) : (
        <ul className="skills-list">
          {rows.map((r) => (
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
      <div className="row" style={{ marginTop: "0.75rem" }}>
        <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder={t("student.skills.hint.placeholder")} />
        <button className="btn primary" disabled={!skill.trim()} onClick={() => void add()}>
          {t("student.skills.button.add")}
        </button>
      </div>
    </Card>
  );
}

function ExportCard({ studentId }: { studentId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "warn" | "bad" | "ok"; text: string } | null>(null);
  async function go(format: "pdf" | "csv", layout: "report" | "state") {
    setBusy(format + layout);
    setMsg(null);
    const r = await exportReport(supabase, { student_id: studentId, format, layout });
    setBusy(null);
    if (r.ok) {
      window.open(r.url, "_blank", "noopener");
      setMsg({ tone: "ok", text: t("student.reports.hint.started") });
    } else setMsg({ tone: r.notDeployed ? "warn" : "bad", text: r.message });
  }
  return (
    <Card title={t("student.reports.title.card")}>
      {msg && (
        <div className={`alert ${msg.tone}`} role="alert">
          {msg.text}
        </div>
      )}
      <InfoTip>{t("student.reports.hint.body")}</InfoTip>
      <div className="row">
        <button className="btn primary" disabled={!!busy} onClick={() => void go("pdf", "state")}>
          {busy === "pdfstate" ? t("student.reports.button.building") : t("student.reports.button.statePdf")}
        </button>
        <button className="btn" disabled={!!busy} onClick={() => void go("pdf", "report")}>
          {t("student.reports.button.hours")}
        </button>
        <button className="btn" disabled={!!busy} onClick={() => void go("csv", "report")}>
          {t("student.reports.button.csv")}
        </button>
      </div>
    </Card>
  );
}

function ResourcesCard({ state, permitOn }: { state: string; permitOn: string | null }) {
  const [d, setD] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    stateResources(supabase, state, permitOn)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [state, permitOn]);
  const links = (d?.links as { kind: string; url: string; label?: string; status?: string }[] | undefined) ?? [];
  const checklist = (d?.checklist as { step: number; text: string }[] | undefined) ?? [];
  return (
    <Card title={t("student.resources.title.card", { state })}>
      {err ? (
        <ErrorBox error={err} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          {checklist.length > 0 && (
            <ol style={{ paddingLeft: 18, marginTop: 0 }}>
              {checklist.map((c) => (
                <li key={c.step}>{c.text}</li>
              ))}
            </ol>
          )}
          {links.length ? (
            <ul style={{ paddingLeft: 18 }}>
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
          ) : (
            <Empty>{t("student.resources.hint.empty")}</Empty>
          )}
        </>
      )}
    </Card>
  );
}
