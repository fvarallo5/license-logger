import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { addStudent, cancelLinkRequest, formerStudentsPage, linkRequestsPage, requestStudentLink, type NewStudent } from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool } from "../session";
import { perms } from "../lib/perms";
import { fmtDate, fmtDateTime, statusTone } from "../lib/format";
import { requestStatusLabel } from "../lib/labels";
import { schoolTimeZone } from "../lib/time";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Pager } from "../components/ui";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { SplitButton } from "../components/kit/SplitButton";
import { Roster } from "./students/Roster";

type Tab = "active" | "requests" | "former";

function joinedVia(code: string): string {
  if (code === "school_added") return t("students.former.label.schoolAdded");
  if (code === "join_code") return t("students.former.label.joinCode");
  return t("kit.status.unknown");
}

function leftReason(code: string | null): string {
  if (!code) return "—";
  if (code === "released") return t("students.former.label.released");
  if (code === "student_left") return t("students.former.label.studentLeft");
  return t("kit.status.unknown");
}

export default function Students() {
  const current = useSchool();
  const schoolId = current.school_id;
  const p = perms(current);
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = raw === "requests" ? "requests" : raw === "former" ? "former" : "active";
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const done = (m: string) => {
    setFlash(m);
    setReloadKey((k) => k + 1);
  };
  const setTab = (next: Tab) => {
    const query = new URLSearchParams(params);
    if (next === "active") query.delete("tab");
    else query.set("tab", next);
    setParams(query, { replace: true });
  };

  return (
    <>
      <PageHeader title={t("students.page.title.main")} desc={t("students.page.hint.desc")}>
        {p.manageStudents && (
          <SplitButton
            label={t("students.add.button.open")}
            onClick={() => setAdding(true)}
            items={[{ id: "link", label: t("students.link.button.open"), onSelect: () => setLinking(true) }]}
          />
        )}
      </PageHeader>
      {flash && (
        <div className="alert ok" role="status">
          {flash}{" "}
          <button className="btn link" onClick={() => setFlash(null)}>
            {t("students.flash.button.dismiss")}
          </button>
        </div>
      )}
      {tab === "active" ? <Roster key={reloadKey} schoolId={schoolId} canAdd={p.manageStudents} onAdd={() => setAdding(true)} /> : null}
      {tab === "requests" ? <Requests key={reloadKey} schoolId={schoolId} canManage={p.manageStudents} onDone={done} /> : null}
      {tab === "former" ? <Former schoolId={schoolId} /> : null}
      {adding && (
        <AddStudent
          schoolId={schoolId}
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false);
            setTab("active");
            done(m);
          }}
        />
      )}
      {linking && (
        <LinkStudent
          schoolId={schoolId}
          onClose={() => setLinking(false)}
          onDone={(m) => {
            setLinking(false);
            setTab("requests");
            done(m);
          }}
        />
      )}
    </>
  );
}

function Requests({ schoolId, canManage, onDone }: { schoolId: string; canManage: boolean; onDone: (m: string) => void }) {
  const zone = schoolTimeZone(useSchool().schools);
  const pg = usePaged((c: number | null) => linkRequestsPage(supabase, schoolId, c ?? 0), schoolId);
  const [err, setErr] = useState<string | null>(null);
  async function cancel(id: string) {
    setErr(null);
    try {
      await cancelLinkRequest(supabase, id);
      onDone(t("students.requests.hint.cancelled"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Card title={t("students.requests.title.card")} count={pg.loading ? "" : pg.rows.length}>
      <InfoTip>{t("students.requests.hint.accept")}</InfoTip>
      {err && <ErrorBox error={err} />}
      {pg.error ? (
        <ErrorBox error={pg.error} onRetry={pg.reload} />
      ) : pg.loading ? (
        <Loading />
      ) : !pg.rows.length ? (
        <Empty>{t("students.requests.hint.empty")}</Empty>
      ) : (
        <table className="t">
          <thead>
            <tr>
              <th>{t("students.requests.column.request")}</th>
              <th>{t("students.requests.column.status")}</th>
              <th>{t("students.requests.column.sent")}</th>
              <th>{t("students.requests.column.expires")}</th>
              <th>{t("students.requests.column.answered")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.student_id.slice(0, 8)}</td>
                <td>
                  <Badge tone={statusTone(r.status)}>{requestStatusLabel(r.status)}</Badge>
                </td>
                <td>{fmtDateTime(r.created_at, zone)}</td>
                <td>{fmtDate(r.expires_at, zone)}</td>
                <td>{fmtDateTime(r.responded_at, zone)}</td>
                <td>
                  {canManage && r.status === "pending" ? (
                    <button className="btn sm danger" onClick={() => void cancel(r.id)}>
                      {t("students.requests.button.cancel")}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager {...pg} />
    </Card>
  );
}

function Former({ schoolId }: { schoolId: string }) {
  const zone = schoolTimeZone(useSchool().schools);
  const pg = usePaged((c: number | null) => formerStudentsPage(supabase, schoolId, c ?? 0), schoolId);
  return (
    <Card title={t("students.former.title.card")} count={pg.loading ? "" : pg.rows.length}>
      <InfoTip>{t("students.former.hint.kept")}</InfoTip>
      {pg.error ? (
        <ErrorBox error={pg.error} onRetry={pg.reload} />
      ) : pg.loading ? (
        <Loading />
      ) : !pg.rows.length ? (
        <Empty>{t("students.former.hint.empty")}</Empty>
      ) : (
        <table className="t">
          <thead>
            <tr>
              <th>{t("students.former.column.name")}</th>
              <th>{t("students.former.column.joined")}</th>
              <th>{t("students.former.column.how")}</th>
              <th>{t("students.former.column.left")}</th>
              <th>{t("students.former.column.reason")}</th>
            </tr>
          </thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.first_name} {r.last_name}
                </td>
                <td>{fmtDate(r.joined_at, zone)}</td>
                <td>{joinedVia(r.joined_via)}</td>
                <td>{fmtDate(r.left_at, zone)}</td>
                <td>{leftReason(r.left_reason)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager {...pg} />
    </Card>
  );
}

function AddStudent({ schoolId, onClose, onDone }: { schoolId: string; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState<NewStudent>({
    first_name: "",
    last_name: "",
    birthday: null,
    parent_name: "",
    parent_email: "",
    instructor_id: null,
    package_hours: null,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof NewStudent) => (e: { target: { value: string } }) =>
    setF({
      ...f,
      [k]: k === "package_hours" ? (e.target.value ? Number(e.target.value) : null) : e.target.value || (k === "birthday" ? null : ""),
    });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await addStudent(supabase, schoolId, f);
      onDone(t("students.add.hint.added", { name: f.first_name }));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("students.add.title.modal")} onClose={onClose}>
      <form onSubmit={submit}>
        {err && <ErrorBox error={err} />}
        <div className="row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="fn">{t("students.add.label.first")}</label>
            <input id="fn" required value={f.first_name} onChange={set("first_name")} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="ln">{t("students.add.label.last")}</label>
            <input id="ln" required value={f.last_name} onChange={set("last_name")} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="bd">{t("students.add.label.birthday")}</label>
          <input id="bd" type="date" value={f.birthday ?? ""} onChange={set("birthday")} />
        </div>
        <div className="field">
          <label htmlFor="pn">{t("students.add.label.parent")}</label>
          <input id="pn" value={f.parent_name} onChange={set("parent_name")} />
        </div>
        <div className="field">
          <label htmlFor="pe">{t("students.add.label.email")}</label>
          <input id="pe" type="email" value={f.parent_email} onChange={set("parent_email")} />
        </div>
        <div className="field">
          <label htmlFor="ph">{t("students.add.label.hours")}</label>
          <input id="ph" type="number" min={0} step={0.5} value={f.package_hours ?? ""} onChange={set("package_hours")} />
        </div>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {busy ? t("students.add.button.busy") : t("students.add.button.save")}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t("students.add.button.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function LinkStudent({ schoolId, onClose, onDone }: { schoolId: string; onClose: () => void; onDone: (m: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await requestStudentLink(supabase, schoolId, code);
      onDone(t("students.link.hint.sent"));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("students.link.title.modal")} onClose={onClose}>
      <InfoTip>{t("students.link.hint.body")}</InfoTip>
      <form onSubmit={submit}>
        {err && <ErrorBox error={err} />}
        <div className="field">
          <label htmlFor="code">{t("students.link.label.code")}</label>
          <input id="code" className="mono" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </div>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {busy ? t("students.link.button.busy") : t("students.link.button.send")}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t("students.link.button.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
