import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { type DriveCursor, pendingDrivesPage, rejectDrive, signLesson, voidDrive } from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool } from "../session";
import { fmtDateTime, fullName, hrs } from "../lib/format";
import { driveKindLabel } from "../lib/labels";
import { schoolTimeZone } from "../lib/time";
import type { Drive } from "../lib/types";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Pager } from "../components/ui";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";

type Action = { drive: Drive; kind: "reject" | "void" };

export default function Drives() {
  const current = useSchool();
  const zone = schoolTimeZone(current.schools);
  const schoolId = current.school_id;
  const pg = usePaged((c: DriveCursor | null) => pendingDrivesPage(supabase, schoolId, c), schoolId);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  async function sign(d: Drive) {
    setBusy(d.id);
    setMsg(null);
    try {
      await signLesson(supabase, d.id);
      setMsg({ tone: "ok", text: t("drives.sign.hint.ok") });
      pg.reload();
    } catch (e) {
      setMsg({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title={t("drives.page.title.main")}
        desc={t("drives.page.hint.desc")}
        info={<InfoTip>{t("drives.page.hint.whoSigns")}</InfoTip>}
      >
        {!pg.loading && <span className="pill">{t("drives.page.hint.queue", { count: pg.rows.length })}</span>}
      </PageHeader>
      {msg && (
        <div className={`alert ${msg.tone}`} role="status">
          {msg.text}
        </div>
      )}
      <Card title={t("drives.pending.title.card")}>
        {pg.error ? (
          <ErrorBox error={pg.error} onRetry={pg.reload} />
        ) : pg.loading ? (
          <Loading />
        ) : !pg.rows.length ? (
          <Empty>{t("drives.pending.hint.empty")}</Empty>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t("drives.table.column.student")}</th>
                  <th>{t("drives.table.column.when")}</th>
                  <th>{t("drives.table.column.type")}</th>
                  <th>{t("drives.table.column.route")}</th>
                  <th>{t("drives.table.column.time")}</th>
                  <th>{t("drives.table.column.night")}</th>
                  <th>{t("drives.table.column.miles")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pg.rows.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link to={`/students/${d.student_id}`}>{fullName(d.students)}</Link>
                    </td>
                    <td>{fmtDateTime(d.started_at, zone)}</td>
                    <td>
                      <Badge tone={d.kind === "lesson" ? "info" : ""}>{driveKindLabel(d.kind)}</Badge>
                    </td>
                    <td>
                      {d.start_label} → {d.end_label}
                    </td>
                    <td className="num">{hrs(d.duration_minutes)}</td>
                    <td className="num">{hrs(d.night_minutes)}</td>
                    <td className="num">{Number(d.distance_miles).toFixed(1)}</td>
                    <td className="row nowrap">
                      {d.kind === "lesson" ? (
                        <button className="btn sm primary" disabled={busy === d.id} onClick={() => void sign(d)}>
                          {t("drives.table.button.sign")}
                        </button>
                      ) : (
                        <span className="muted" title={t("drives.table.hint.family")}>
                          {t("drives.table.label.family")}
                        </span>
                      )}
                      <button className="btn sm" onClick={() => setAction({ drive: d, kind: "reject" })}>
                        {t("drives.table.button.reject")}
                      </button>
                      <button className="btn sm danger" onClick={() => setAction({ drive: d, kind: "void" })}>
                        {t("drives.table.button.void")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pg} />
      </Card>
      {action && (
        <ReasonModal
          action={action}
          onClose={() => setAction(null)}
          onDone={(text) => {
            setAction(null);
            setMsg({ tone: "ok", text });
            pg.reload();
          }}
        />
      )}
    </>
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
      onDone(isVoid ? t("drives.void.hint.done") : t("drives.reject.hint.done"));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={isVoid ? t("drives.void.title.modal") : t("drives.reject.title.modal")} onClose={onClose}>
      <p className="muted">
        {fullName(action.drive.students)} · {fmtDateTime(action.drive.started_at, zone)} · {hrs(action.drive.duration_minutes)}
      </p>
      {err && <ErrorBox error={err} />}
      <div className="field">
        <label htmlFor="reason">{isVoid ? t("drives.reason.label.required") : t("drives.reason.label.optional")}</label>
        <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="row">
        <button
          className={`btn ${isVoid ? "danger" : "primary"}`}
          disabled={busy || (isVoid && reason.trim().length < 3)}
          onClick={() => void submit()}
        >
          {isVoid ? t("drives.void.button.submit") : t("drives.reject.button.submit")}
        </button>
        <button className="btn" onClick={onClose}>
          {t("drives.reason.button.cancel")}
        </button>
      </div>
    </Modal>
  );
}
