import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { friendly, getStudent, listInvoices, listMyFamilyLinks, requestSlot, ruleProgress } from "../../lib/api";
import { invoiceStatusLabel } from "../../lib/labels";
import { formatCents } from "../../lib/money";
import { useSession } from "../../session";
import { t } from "../../l10n";
import { InfoTip } from "../../components/kit/InfoTip";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "../../components/ui";

type LinkRow = { student_id: string; school_id: string; relationship: string | null };

export default function PortalApp() {
  const { session } = useSession();
  const [links, setLinks] = useState<LinkRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [studentId, setStudentId] = useState<string>("");
  const [hours, setHours] = useState<string>("");
  const [invoices, setInvoices] = useState<{ doc_number: string | null; balance_cents: number; status: string }[]>([]);
  const [note, setNote] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const rows = await listMyFamilyLinks(supabase);
      setLinks(rows);
      if (rows[0] && !studentId) setStudentId(rows[0].student_id);
    } catch (e) {
      // Demo / staff may have no family_links — soft empty
      setLinks([]);
      setErr(friendly(e));
    }
  }, [studentId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!studentId || !links?.length) return;
    const link = links.find((l) => l.student_id === studentId) ?? links[0];
    void (async () => {
      try {
        const prog = await ruleProgress(supabase, studentId);
        const practice =
          (prog as { practice_minutes?: number; practice_hours?: number })?.practice_hours ??
          ((prog as { practice_minutes?: number })?.practice_minutes ?? 0) / 60;
        setHours(String(practice));
        const inv = await listInvoices(supabase, link.school_id).catch(() => []);
        setInvoices(
          inv
            .filter((i) => i.student_id === studentId)
            .map((i) => ({ doc_number: i.doc_number, balance_cents: i.balance_cents, status: i.status })),
        );
      } catch {
        setHours("—");
      }
    })();
  }, [studentId, links]);

  async function submitRequest() {
    if (!links?.length || !studentId || !start || !end) return;
    const link = links.find((l) => l.student_id === studentId);
    if (!link) return;
    setBusy(true);
    setMsg(null);
    try {
      // Instructor required — use school's first instructor from studentsPage instructor_id or placeholder RPC
      const stu = await getStudent(supabase, studentId).catch(() => null);
      const instructorId = (stu as { instructor_id?: string } | null)?.instructor_id;
      if (!instructorId) throw new Error(t("portal.error.noInstructor"));
      await requestSlot(supabase, {
        schoolId: link.school_id,
        studentId,
        instructorId,
        startAt: new Date(start).toISOString(),
        endAt: new Date(end).toISOString(),
        note,
      });
      setMsg(t("portal.message.requestSent"));
      setNote("");
    } catch (e) {
      setMsg(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  // Demo mode: show sample portal when no links
  const demo = !links?.length;

  return (
    <div className="portal-shell">
      <header className="top">
        <div className="logo">
          <i />
          {t("portal.title.brand")}
        </div>
        <div className="spacer" />
        <span className="who">{session?.user.email}</span>
        <Link className="btn sm" to="/board">
          {t("portal.button.desk")}
        </Link>
        <button className="btn sm" onClick={() => void supabase.auth.signOut()}>
          {t("portal.button.signOut")}
        </button>
      </header>
      <main>
        <PageHeader title={t("portal.title.page")} desc={t("portal.subtitle.text")} />
        {err && !demo && <ErrorBox error={err} onRetry={load} />}
        {links === null ? (
          <Loading />
        ) : demo ? (
          <Card title={t("portal.title.noStudents")}>
            <Empty>
              {t("portal.hint.noLinked")} {t("portal.hint.deskOpen")} <Link to="/board">{t("portal.label.board")}</Link>.
            </Empty>
          </Card>
        ) : (
          <>
            <Card title={t("portal.title.students")}>
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label={t("portal.label.student")}>
                {links.map((l) => (
                  <option key={l.student_id} value={l.student_id}>
                    {l.student_id.slice(0, 8)}…
                  </option>
                ))}
              </select>
              <p style={{ marginTop: "0.75rem" }}>
                {t("portal.label.practice")} <strong>{hours}</strong>
              </p>
            </Card>
            <Card title={t("portal.title.request")}>
              {msg && (
                <div className="alert warn" role="status">
                  {msg}
                </div>
              )}
              <label>
                {t("portal.label.start")}
                <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label>
                {t("portal.label.end")}
                <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
              <label>
                {t("portal.label.note")}
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("portal.label.pickup")} />
              </label>
              <button className="btn primary" disabled={busy || !start || !end} onClick={() => void submitRequest()}>
                {t("portal.button.send")}
              </button>
              <InfoTip>{t("portal.message.requestHint")}</InfoTip>
            </Card>
            <Card title={t("portal.title.billing")} count={invoices.length}>
              {!invoices.length ? (
                <Empty>{t("portal.hint.noInvoices")}</Empty>
              ) : (
                <ul>
                  {invoices.map((i, idx) => (
                    <li key={idx}>
                      {t("portal.invoice.line", {
                        doc: i.doc_number || t("portal.label.invoice"),
                        status: invoiceStatusLabel(i.status),
                        amount: formatCents(i.balance_cents),
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
