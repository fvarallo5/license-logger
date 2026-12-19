import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { friendly, listBillingCustomers, listInvoices, recordPayment } from "../lib/api";
import { statusTone } from "../lib/format";
import { invoiceStatusLabel } from "../lib/labels";
import { useSchool } from "../session";
import type { Invoice } from "../lib/types";
import { t } from "../l10n";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";

export default function PayPage() {
  const schoolId = useSchool().school_id;
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [customers, setCustomers] = useState<{ id: string; display_name: string; student_id: string | null }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [inv, cust] = await Promise.all([listInvoices(supabase, schoolId), listBillingCustomers(supabase, schoolId).catch(() => [])]);
      setInvoices(inv);
      setCustomers(cust);
    } catch (e) {
      setErr(friendly(e));
      setInvoices([]);
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openPay(inv: Invoice) {
    setPayFor(inv);
    setAmount(String(inv.balance || inv.total || ""));
    setMethod("cash");
    setReference("");
    const match = customers.find((c) => c.student_id && c.student_id === inv.student_id);
    setCustomerId(match?.id ?? customers[0]?.id ?? "");
  }

  async function savePay() {
    if (!payFor || !customerId) return;
    setBusy(true);
    try {
      await recordPayment(supabase, {
        schoolId,
        customerId,
        invoiceId: payFor.id,
        studentId: payFor.student_id,
        amount: Number(amount),
        method,
        reference,
      });
      setPayFor(null);
      await load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const open = (invoices ?? []).filter((i) => i.status === "open" || i.status === "partially_paid" || i.status === "draft");

  return (
    <>
      <PageHeader title={t("pay.title.page")} desc={t("pay.subtitle.text")}>
        <div className="ph-btn-row">
          <Link className="btn" to="/packages">
            {t("pay.button.packages")}
          </Link>
          <Link className="btn" to="/quickbooks">
            {t("pay.button.quickBooks")}
          </Link>
        </div>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}
      <Card title={t("pay.title.open")} count={open.length}>
        {invoices === null ? (
          <Loading />
        ) : !invoices.length ? (
          <Empty>
            {t("pay.hint.empty")} {t("pay.hint.emptyNext")}
          </Empty>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t("pay.column.doc")}</th>
                  <th>{t("pay.column.date")}</th>
                  <th>{t("pay.column.status")}</th>
                  <th className="num">{t("pay.column.total")}</th>
                  <th className="num">{t("pay.column.balance")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const canRecord = i.balance > 0 && i.status !== "void";
                  return (
                    <tr key={i.id}>
                      <td>{i.doc_number || i.id.slice(0, 8)}</td>
                      <td>{i.txn_date}</td>
                      <td>
                        <Badge tone={statusTone(i.status)}>{invoiceStatusLabel(i.status)}</Badge>
                      </td>
                      <td className="num">${Number(i.total).toFixed(2)}</td>
                      <td className="num">${Number(i.balance).toFixed(2)}</td>
                      <td>
                        {canRecord && (
                          <button className="btn sm primary" onClick={() => openPay(i)}>
                            {t("pay.button.record")}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {payFor && (
        <Modal title={t("pay.title.record")} onClose={() => setPayFor(null)}>
          <label>
            {t("pay.label.customer")}
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
              <option value="">{t("pay.label.selectCustomer")}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.display_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("pay.label.amount")}
            <input type="number" min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            {t("pay.label.method")}
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="cash">{t("pay.label.cash")}</option>
              <option value="card">{t("pay.label.card")}</option>
              <option value="check">{t("pay.label.check")}</option>
              <option value="ach">{t("pay.label.ach")}</option>
              <option value="other">{t("pay.label.other")}</option>
            </select>
          </label>
          <label>
            {t("pay.label.reference")}
            <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("pay.label.referencePlaceholder")} />
          </label>
          <div className="row end">
            <button className="btn" onClick={() => setPayFor(null)}>
              {t("pay.button.cancel")}
            </button>
            <button className="btn primary" disabled={busy || !customerId || !(Number(amount) > 0)} onClick={() => void savePay()}>
              {t("pay.button.save")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
