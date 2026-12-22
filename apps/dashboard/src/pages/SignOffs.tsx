import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  type DriveCursor,
  driveSkillIds,
  driveSkillLabels,
  friendly,
  pendingDrivesPage,
  rejectDrive,
  remindFamily,
  setDriveSkills,
  signLesson,
  voidDrive,
} from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool } from "../session";
import { useAttention } from "../lib/useAttention";
import { perms } from "../lib/perms";
import { fmtDateTime, fullName, hrs } from "../lib/format";
import { driveKindLabel } from "../lib/labels";
import { skillsLocked } from "../lib/skills";
import { schoolTimeZone } from "../lib/time";
import { parseSignOffFilter, scopeForFilter, signMany, type BulkFailure, type SignOffFilter } from "../lib/signoffs";
import type { Drive } from "../lib/types";
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader, Pager } from "../components/ui";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { FilterChips } from "../components/kit/FilterChips";
import { DataTable, type DataColumn, type RowAction } from "../components/kit/DataTable";
import { NoticeBanner } from "../components/kit/NoticeBanner";
import { Toast } from "../components/kit/Toast";
import { SkillPicker, SkillPills } from "../components/SkillPicker";

type Action = { drive: Drive; kind: "reject" | "void" };

const driveName = (d: Drive) => fullName(d.students);

export default function SignOffs() {
  const current = useSchool();
  const zone = schoolTimeZone(current.schools);
  const schoolId = current.school_id;
  const p = perms(current);
  const attention = useAttention();
  const [params, setParams] = useSearchParams();
  const filter = parseSignOffFilter(params.get("filter"));
  const studentId = params.get("student") ?? undefined;
  const driveId = params.get("drive") ?? undefined;
  const scoped = Boolean(studentId || driveId);
  const scope = useMemo(() => (scoped ? { studentId, driveId } : scopeForFilter(filter)), [scoped, studentId, driveId, filter]);
  const pg = usePaged(
    (c: DriveCursor | null) => pendingDrivesPage(supabase, schoolId, c, scope),
    `${schoolId}:${scoped ? `${studentId ?? ""}:${driveId ?? ""}` : filter}`,
  );
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<BulkFailure[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [signing, setSigning] = useState<Drive | null>(null);
  const [skillLabels, setSkillLabels] = useState<Record<string, string[]>>({});

  const rowKey = pg.rows.map((d) => d.id).join(",");
  useEffect(() => {
    const ids = rowKey ? rowKey.split(",") : [];
    if (!ids.length) {
      setSkillLabels({});
      return;
    }
    let live = true;
    driveSkillLabels(supabase, ids)
      .then((map) => {
        if (live) setSkillLabels(map);
      })
      .catch(() => {
        if (live) setSkillLabels({});
      });
    return () => {
      live = false;
    };
  }, [rowKey]);

  // Drop selections for drives that left the list.
  useEffect(() => {
    setSelected((prev) => {
      const here = new Set(pg.rows.filter((d) => d.kind === "lesson").map((d) => d.id));
      const keep = [...prev].filter((id) => here.has(id));
      return keep.length === prev.size ? prev : new Set(keep);
    });
  }, [pg.rows]);

  function changed() {
    pg.reload();
    void attention.refresh();
  }

  function setFilter(next: SignOffFilter) {
    const query = new URLSearchParams();
    if (next !== "school") query.set("filter", next);
    setParams(query, { replace: true });
  }

  function clearScope() {
    const query = new URLSearchParams();
    if (filter !== "school") query.set("filter", filter);
    setParams(query, { replace: true });
  }

  async function sign(d: Drive, skillIds: string[] | null) {
    setBusy(d.id);
    setToast(null);
    setError(null);
    try {
      if (skillIds && !skillsLocked(d.status)) await setDriveSkills(supabase, d.id, skillIds);
      await signLesson(supabase, d.id);
      setSigning(null);
      setToast(t("signoffs.sign.hint.ok"));
      changed();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  async function remind(d: Drive) {
    setBusy(d.id);
    setToast(null);
    setError(null);
    try {
      await remindFamily(supabase, d.id);
      setToast(t("signoffs.remind.hint.ok", { name: driveName(d) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function signSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    const names = new Map(pg.rows.map((d) => [d.id, driveName(d)]));
    setBulkBusy(true);
    setError(null);
    setFailures([]);
    setToast(t("signoffs.bulk.hint.progress", { done: 0, total: ids.length }));
    const result = await signMany(
      ids,
      (id) => signLesson(supabase, id),
      (done, total) => setToast(t("signoffs.bulk.hint.progress", { done, total })),
    );
    setFailures(result.failed.map((f) => ({ id: f.id, message: `${names.get(f.id) ?? t("signoffs.bulk.label.drive")}: ${f.message}` })));
    setToast(t("signoffs.bulk.hint.done", { signed: result.signed.length, total: ids.length }));
    setSelected(new Set());
    setBulkBusy(false);
    changed();
  }

  const menu = (d: Drive): RowAction[] => {
    const items: RowAction[] = [
      { id: "reject", label: t("signoffs.row.button.reject"), onSelect: () => setAction({ drive: d, kind: "reject" }) },
    ];
    if (p.manageStudents)
      items.push({ id: "void", label: t("signoffs.row.button.void"), onSelect: () => setAction({ drive: d, kind: "void" }) });
    return items;
  };

  const primary = (d: Drive) =>
    d.kind === "lesson" ? (
      <button className="btn sm primary" disabled={busy === d.id || bulkBusy} onClick={() => setSigning(d)}>
        {t("signoffs.row.button.sign")}
      </button>
    ) : (
      <span className="row nowrap">
        <span className="muted" title={t("signoffs.row.hint.family")}>
          {t("signoffs.row.label.family")}
        </span>
        {p.manageStudents ? (
          <button className="btn sm" disabled={busy === d.id} onClick={() => void remind(d)}>
            {t("signoffs.row.button.remind")}
          </button>
        ) : null}
      </span>
    );

  const columns: DataColumn<Drive>[] = [
    {
      id: "student",
      header: t("signoffs.table.column.student"),
      cell: (d) => <Link to={`/students/${d.student_id}`}>{driveName(d)}</Link>,
    },
    { id: "when", header: t("signoffs.table.column.when"), cell: (d) => fmtDateTime(d.started_at, zone) },
    {
      id: "type",
      header: t("signoffs.table.column.type"),
      cell: (d) => <Badge tone={d.kind === "lesson" ? "info" : ""}>{driveKindLabel(d.kind)}</Badge>,
    },
    { id: "route", header: t("signoffs.table.column.route"), cell: (d) => `${d.start_label} → ${d.end_label}` },
    { id: "time", header: t("signoffs.table.column.time"), cell: (d) => hrs(d.duration_minutes) },
    { id: "night", header: t("signoffs.table.column.night"), cell: (d) => hrs(d.night_minutes) },
    { id: "miles", header: t("signoffs.table.column.miles"), cell: (d) => Number(d.distance_miles).toFixed(1) },
    { id: "skills", header: t("signoffs.table.column.skills"), cell: (d) => <SkillPills labels={skillLabels[d.id]} /> },
    { id: "action", header: t("signoffs.table.column.action"), cell: primary },
  ];

  const chips = [
    { id: "school", label: t("signoffs.filter.school", { count: attention.signOffs }), selected: !scoped && filter === "school" },
    { id: "family", label: t("signoffs.filter.family"), selected: !scoped && filter === "family" },
    { id: "all", label: t("signoffs.filter.all"), selected: !scoped && filter === "all" },
  ];

  return (
    <>
      <PageHeader title={t("signoffs.page.title")} desc={t("signoffs.page.desc")} info={<InfoTip>{t("signoffs.page.whoSigns")}</InfoTip>}>
        {!attention.loading && <span className="pill">{t("signoffs.page.queue", { count: attention.signOffs })}</span>}
      </PageHeader>
      <FilterChips chips={chips} onToggle={(id) => setFilter(id as SignOffFilter)} label={t("signoffs.filter.label")} />
      {scoped && (
        <NoticeBanner>
          {t("signoffs.scope.hint")}{" "}
          <button className="btn link" onClick={clearScope}>
            {t("signoffs.scope.button.clear")}
          </button>
        </NoticeBanner>
      )}
      {error && <ErrorBox error={error} />}
      {failures.length > 0 && (
        <NoticeBanner tone="warn">
          <strong>{t("signoffs.bulk.hint.failed", { count: failures.length })}</strong>
          <ul>
            {failures.map((f) => (
              <li key={f.id}>{f.message}</li>
            ))}
          </ul>
        </NoticeBanner>
      )}
      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
      {selected.size > 0 && (
        <div className="row">
          <button className="btn primary" disabled={bulkBusy} onClick={() => void signSelected()}>
            {t("signoffs.bulk.button.sign", { count: selected.size })}
          </button>
          <button className="btn" disabled={bulkBusy} onClick={() => setSelected(new Set())}>
            {t("signoffs.bulk.button.clear")}
          </button>
        </div>
      )}
      {pg.error ? (
        <ErrorBox error={pg.error} onRetry={pg.reload} />
      ) : pg.loading ? (
        <Loading />
      ) : !pg.rows.length ? (
        <Empty>{filter === "family" && !scoped ? t("signoffs.empty.family") : t("signoffs.empty.school")}</Empty>
      ) : (
        <DataTable
          rows={pg.rows}
          columns={columns}
          rowId={(d) => d.id}
          rowName={(d) => `${driveName(d)}, ${fmtDateTime(d.started_at, zone)}`}
          caption={t("signoffs.table.caption")}
          hideCaption
          selectable
          selectedIds={selected}
          onSelectedChange={setSelected}
          canSelect={(d) => d.kind === "lesson"}
          rowMenu={menu}
          cardRender={(d) => (
            <div className="stack">
              <div className="row">
                <Link to={`/students/${d.student_id}`}>{driveName(d)}</Link>
                <Badge tone={d.kind === "lesson" ? "info" : ""}>{driveKindLabel(d.kind)}</Badge>
              </div>
              <div className="muted">
                {t("signoffs.card.summary", {
                  when: fmtDateTime(d.started_at, zone),
                  time: hrs(d.duration_minutes),
                  miles: Number(d.distance_miles).toFixed(1),
                })}
              </div>
              <div className="muted">
                {d.start_label} → {d.end_label}
              </div>
              <SkillPills labels={skillLabels[d.id]} />
              {primary(d)}
            </div>
          )}
        />
      )}
      <Pager {...pg} />
      {signing && !skillsLocked(signing.status) ? (
        <SignPanel
          drive={signing}
          schoolId={schoolId}
          busy={busy === signing.id}
          error={error}
          onClose={() => setSigning(null)}
          onSign={(skillIds) => void sign(signing, skillIds)}
        />
      ) : null}
      {action && (
        <ReasonModal
          action={action}
          onClose={() => setAction(null)}
          onDone={(text) => {
            setAction(null);
            setToast(text);
            changed();
          }}
        />
      )}
    </>
  );
}

function SignPanel({
  drive,
  schoolId,
  busy,
  error,
  onClose,
  onSign,
}: {
  drive: Drive;
  schoolId: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSign: (skillIds: string[] | null) => void;
}) {
  const zone = schoolTimeZone(useSchool().schools);
  const [selected, setSelected] = useState<string[]>([]);
  const dirty = useRef(false);
  useEffect(() => {
    let live = true;
    driveSkillIds(supabase, drive.id)
      .then((ids) => {
        if (live && !dirty.current) setSelected(ids);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [drive.id]);
  if (skillsLocked(drive.status)) return null;
  return (
    <Modal title={t("signoffs.sign.title")} onClose={onClose}>
      <p className="muted">
        {driveName(drive)} · {fmtDateTime(drive.started_at, zone)} · {hrs(drive.duration_minutes)}
      </p>
      {error ? <ErrorBox error={error} /> : null}
      <SkillPicker
        schoolId={schoolId}
        selected={selected}
        busy={busy}
        onChange={(ids) => {
          dirty.current = true;
          setSelected(ids);
        }}
      />
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => onSign(dirty.current ? selected : null)}>
          {t("signoffs.sign.button.confirm")}
        </button>
        <button className="btn" onClick={onClose}>
          {t("signoffs.reason.button.cancel")}
        </button>
      </div>
    </Modal>
  );
}

function ReasonModal({ action, onClose, onDone }: { action: Action; onClose: () => void; onDone: (text: string) => void }) {
  const zone = schoolTimeZone(useSchool().schools);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isVoid = action.kind === "void";
  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      if (isVoid) await voidDrive(supabase, action.drive.id, reason);
      else await rejectDrive(supabase, action.drive.id, reason);
      onDone(isVoid ? t("signoffs.void.hint.done") : t("signoffs.reject.hint.done"));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={isVoid ? t("signoffs.void.title") : t("signoffs.reject.title")} onClose={onClose}>
      <p className="muted">
        {driveName(action.drive)} · {fmtDateTime(action.drive.started_at, zone)} · {hrs(action.drive.duration_minutes)}
      </p>
      {err && <ErrorBox error={err} />}
      <div className="field">
        <label htmlFor="reason">{t("signoffs.reason.label")}</label>
        <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="row">
        <button
          className={`btn ${isVoid ? "danger" : "primary"}`}
          disabled={busy || reason.trim().length < 3}
          onClick={() => void submit()}
        >
          {isVoid ? t("signoffs.void.button.submit") : t("signoffs.reject.button.submit")}
        </button>
        <button className="btn" onClick={onClose}>
          {t("signoffs.reason.button.cancel")}
        </button>
      </div>
    </Modal>
  );
}
