import { useCallback, useEffect, useRef, useState } from "react";
import { SkillPicker, SkillPills } from "../../components/SkillPicker";
import { EmptyState } from "../../components/kit/EmptyState";
import { ErrorState } from "../../components/kit/ErrorState";
import { LoadingState } from "../../components/kit/LoadingState";
import { PageHeader } from "../../components/kit/PageHeader";
import { Toast } from "../../components/kit/Toast";
import { ErrorBox, Modal } from "../../components/ui";
import { t } from "../../l10n/t";
import {
  driveSkillIds,
  familyPendingDrives,
  friendly,
  rejectDrive,
  setDriveSkills,
  signPracticeDrive,
  type FamilyDriveCursor,
} from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { formatDateTime } from "../../lib/time";
import type { FamilyDrive } from "../../lib/types";
import { useFamilyStudent } from "../context";

type State = { rows: FamilyDrive[]; next: FamilyDriveCursor | null; loading: boolean; error: string | null };

function miles(value: number | null): string {
  const n = Number(value ?? 0);
  return (Math.round(n * 10) / 10).toFixed(1);
}

export default function SignDrives() {
  const { student, name, zone, canSign, self } = useFamilyStudent();
  const [state, setState] = useState<State>({ rows: [], next: null, loading: true, error: null });
  const [signing, setSigning] = useState<FamilyDrive | null>(null);
  const [rejecting, setRejecting] = useState<FamilyDrive | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const loadPage = useCallback(
    async (before: FamilyDriveCursor | null) => {
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const page = await familyPendingDrives(supabase, student.id, before);
        setState((s) => ({ rows: before ? [...s.rows, ...page.rows] : page.rows, next: page.next, loading: false, error: null }));
      } catch (e) {
        setState((s) => ({ ...s, loading: false, error: friendly(e) }));
      }
    },
    [student.id],
  );

  useEffect(() => {
    if (!canSign) return;
    void loadPage(null);
  }, [canSign, loadPage, tick]);

  const describe = (drive: FamilyDrive) =>
    t("family.sign.message.when", { when: formatDateTime(drive.started_at, zone), minutes: drive.duration_minutes });

  async function confirmSign(skillIds: string[] | null) {
    if (!signing) return;
    const drive = signing;
    setBusy(true);
    setActionError(null);
    try {
      if (skillIds) await setDriveSkills(supabase, drive.drive_id, skillIds);
      await signPracticeDrive(supabase, drive.drive_id);
      setSigning(null);
      setState((s) => ({ ...s, rows: s.rows.filter((row) => row.drive_id !== drive.drive_id) }));
      setToast(t("family.sign.message.signed"));
    } catch (e) {
      setSigning(null);
      setActionError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <PageHeader title={t("family.title.signDrives")} desc={self ? t("family.sign.descSelf") : t("family.sign.desc", { name })} />
  );

  if (self || !canSign) {
    return (
      <>
        {header}
        {self ? (
          <EmptyState title={t("family.sign.title.self")}>{t("family.sign.empty.self")}</EmptyState>
        ) : (
          <EmptyState title={t("family.sign.title.cannot")}>{t("family.sign.empty.cannot")}</EmptyState>
        )}
      </>
    );
  }

  return (
    <>
      {header}
      {actionError ? <ErrorBox error={actionError} /> : null}
      {state.error ? (
        <ErrorState message={state.error} onRetry={() => setTick((n) => n + 1)} />
      ) : state.loading && !state.rows.length ? (
        <LoadingState />
      ) : !state.rows.length ? (
        <EmptyState title={t("family.sign.title.empty")}>{t("family.sign.empty.body")}</EmptyState>
      ) : (
        <ul className="family-drives" aria-label={t("family.sign.label.list")}>
          {state.rows.map((drive) => (
            <li key={drive.drive_id} className="card family-drive">
              <div className="family-drive-copy">
                <strong>{formatDateTime(drive.started_at, zone)}</strong>
                <span>
                  {t("family.sign.message.length", { minutes: drive.duration_minutes })}
                  {drive.night_minutes > 0 ? ` · ${t("family.sign.message.night", { minutes: drive.night_minutes })}` : ""}
                  {` · ${t("family.sign.message.miles", { miles: miles(drive.distance_miles) })}`}
                </span>
                {drive.supervisor_name ? (
                  <span className="muted">{t("family.sign.message.with", { name: drive.supervisor_name })}</span>
                ) : null}
                <SkillPills labels={drive.skill_labels} />
              </div>
              <div className="family-drive-actions">
                <button
                  type="button"
                  className="btn"
                  aria-label={t("family.sign.label.reject", { when: describe(drive) })}
                  onClick={() => setRejecting(drive)}
                >
                  {t("family.sign.button.reject")}
                </button>
                <button
                  type="button"
                  className="btn primary"
                  aria-label={t("family.sign.label.sign", { when: describe(drive) })}
                  onClick={() => setSigning(drive)}
                >
                  {t("family.sign.button.sign")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {state.next ? (
        <button type="button" className="btn" disabled={state.loading} onClick={() => void loadPage(state.next)}>
          {t("family.sign.button.more")}
        </button>
      ) : null}
      {signing ? (
        <FamilySignDialog
          drive={signing}
          schoolId={student.school_id}
          name={name}
          when={describe(signing)}
          busy={busy}
          onCancel={() => setSigning(null)}
          onConfirm={(skillIds) => {
            if (!busy) void confirmSign(skillIds);
          }}
        />
      ) : null}
      {rejecting ? (
        <RejectDialog
          drive={rejecting}
          describe={describe(rejecting)}
          name={name}
          onClose={() => setRejecting(null)}
          onDone={() => {
            const id = rejecting.drive_id;
            setRejecting(null);
            setState((s) => ({ ...s, rows: s.rows.filter((row) => row.drive_id !== id) }));
            setToast(t("family.sign.message.rejected", { name }));
          }}
        />
      ) : null}
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </>
  );
}

function FamilySignDialog({
  drive,
  schoolId,
  name,
  when,
  busy,
  onCancel,
  onConfirm,
}: {
  drive: FamilyDrive;
  schoolId: string | null;
  name: string;
  when: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (skillIds: string[] | null) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const dirty = useRef(false);
  useEffect(() => {
    let live = true;
    driveSkillIds(supabase, drive.drive_id)
      .then((ids) => {
        if (live && !dirty.current) setSelected(ids);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [drive.drive_id]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="modal-bg" onClick={onCancel}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="family-sign-title"
        aria-describedby="family-sign-body"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="family-sign-title">{t("family.sign.title.confirm")}</h2>
        <p id="family-sign-body">{t("family.sign.message.confirm", { when, name })}</p>
        <SkillPicker
          schoolId={schoolId}
          selected={selected}
          busy={busy}
          onChange={(ids) => {
            dirty.current = true;
            setSelected(ids);
          }}
        />
        <div className="row end">
          <button type="button" className="btn" onClick={onCancel}>
            {t("kit.confirm.cancel")}
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => onConfirm(dirty.current ? selected : null)}>
            {busy ? t("family.sign.button.signing") : t("family.sign.button.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}

function RejectDialog({
  drive,
  describe,
  name,
  onClose,
  onDone,
}: {
  drive: FamilyDrive;
  describe: string;
  name: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      await rejectDrive(supabase, drive.drive_id, reason.trim());
      onDone();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("family.reject.title.dialog")} onClose={onClose}>
      <p className="muted">{describe}</p>
      {err ? <ErrorBox error={err} /> : null}
      <div className="field">
        <label htmlFor="family-reject-reason">{t("family.reject.label.reason")}</label>
        <input id="family-reject-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        <small className="muted">{t("family.reject.hint.reason", { name })}</small>
      </div>
      <div className="row">
        <button type="button" className="btn danger" disabled={busy || reason.trim().length < 3} onClick={() => void submit()}>
          {t("family.reject.button.submit")}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {t("family.reject.button.cancel")}
        </button>
      </div>
    </Modal>
  );
}
