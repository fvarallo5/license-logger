import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { friendly, invoiceTotals, listBillingCustomers, listInvoices, recordPayment, type InvoiceTotals } from "../lib/api";
import { fmtDate, fullName, statusTone } from "../lib/format";
import { invoiceStatusLabel } from "../lib/labels";
import { centsToDollarInput, formatCents, parseDollarsToCents, sumCents } from "../lib/money";
import { periodFor } from "../lib/payPeriod";
import { schoolTimeZone } from "../lib/time";
import { useSchool } from "../session";
import type { Invoice } from "../lib/types";
import { t } from "../l10n";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";
import { InfoTip } from "../components/kit/InfoTip";
import { FilterChips } from "../components/kit/FilterChips";
import { DataTable, type DataColumn } from "../components/kit/DataTable";
import { Toast } from "../components/kit/Toast";

type Filter = "open" | "paid" | "all";
type Customer = { id: string; display_name: string; student_id: string | null };

const isPayable = (i: Invoice) => i.balance_cents > 0 && (i.status === "open" || i.status === "partially_paid");
const matchesFilter = (i: Invoice, f: Filter) =>
  f === "all" ? true : f === "paid" ? i.status === "paid" : i.status === "open" || i.status === "partially_paid";

export default function PayPage() {
  const current = useSchool();
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [totals, setTotals] = useState<InvoiceTotals | null>(null);
  const [filter, setFilter] = useState<Filter>("open");
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ invoice: Invoice | null } | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    const month = periodFor("thisMonth", new Date(), zone);
    try {
      const [inv, cust, sums] = await Promise.all([
        listInvoices(supabase, schoolId),
        listBillingCustomers(supabase, schoolId).catch(() => []),
        invoiceTotals(supabase, schoolId, month.from, month.to).catch(() => null),
      ]);
      setInvoices(inv);
      setCustomers(cust);
      setTotals(sums);
    } catch (e) {
      setErr(friendly(e));
      setInvoices([]);
    }
  }, [schoolId, zone]);

  useEffect(() => {
    void load();
  }, [load]);

  const payable = useMemo(() => (invoices ?? []).filter(isPayable), [invoices]);
  const shown = useMemo(() => (invoices ?? []).filter((i) => matchesFilter(i, filter)), [invoices, filter]);

  const columns: DataColumn<Invoice>[] = [
    { id: "invoice", header: t("pay.column.invoice"), cell: (i) => i.doc_number || i.id.slice(0, 8) },
    {
      id: "student",
      header: t("pay.column.student"),
      cell: (i) => (i.student_id ? <Link to={`/students/${i.student_id}`}>{fullName(i.students)}</Link> : "—"),
    },
    { id: "date", header: t("pay.column.date"), cell: (i) => fmtDate(i.txn_date, zone), sortValue: (i) => i.txn_date },
    {
      id: "status",
      header: t("pay.column.status"),
      cell: (i) => <Badge tone={statusTone(i.status)}>{invoiceStatusLabel(i.status)}</Badge>,
    },
    { id: "total", header: t("pay.column.total"), cell: (i) => formatCents(i.total_cents), sortValue: (i) => i.total_cents },
    { id: "balance", header: t("pay.column.balance"), cell: (i) => formatCents(i.balance_cents), sortValue: (i) => i.balance_cents },
    {
      id: "action",
      header: t("pay.column.action"),
      cell: (i) =>
        isPayable(i) ? (
          <button className="btn sm primary" onClick={() => setDialog({ invoice: i })}>
            {t("pay.button.record")}
          </button>
        ) : null,
    },
  ];

  const chips = [
    { id: "open", label: t("pay.filter.open"), selected: filter === "open" },
    { id: "paid", label: t("pay.filter.paid"), selected: filter === "paid" },
    { id: "all", label: t("pay.filter.all"), selected: filter === "all" },
  ];

  return (
    <>
      <PageHeader title={t("shell.title.invoices")} info={<InfoTip>{t("pay.hint.info")}</InfoTip>}>
        <button className="btn primary" disabled={!payable.length} onClick={() => setDialog({ invoice: null })}>
          {t("pay.button.record")}
        </button>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}
      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
      <section className="kpi-grid" aria-label={t("pay.totals.label")}>
        <div className="kpi">
          <div className="kpi-label">{t("pay.totals.outstanding")}</div>
          <div className="kpi-value">{totals ? formatCents(totals.outstanding_cents) : "—"}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">{t("pay.totals.collected")}</div>
          <div className="kpi-value">{totals ? formatCents(totals.collected_cents) : "—"}</div>
        </div>
      </section>
      <FilterChips chips={chips} onToggle={(id) => setFilter(id as Filter)} label={t("pay.filter.label")} />
      <Card title={t("pay.title.invoices")} count={invoices ? shown.length : undefined}>
        {invoices === null ? (
          <Loading />
        ) : !shown.length ? (
          <Empty>
            {t("pay.hint.empty")} {t("pay.hint.emptyNext")}
          </Empty>
        ) : (
          <DataTable
            rows={shown}
            columns={columns}
            rowId={(i) => i.id}
            rowName={(i) => i.doc_number || i.id.slice(0, 8)}
            caption={t("pay.table.caption")}
            hideCaption
            cardRender={(i) => (
              <div className="stack">
                <div className="row">
                  <strong>{i.doc_number || i.id.slice(0, 8)}</strong>
                  <Badge tone={statusTone(i.status)}>{invoiceStatusLabel(i.status)}</Badge>
                </div>
                <div className="muted">{i.student_id ? fullName(i.students) : "—"}</div>
                <div>
                  {formatCents(i.balance_cents)} / {formatCents(i.total_cents)}
                </div>
                {isPayable(i) && (
                  <button className="btn sm primary" onClick={() => setDialog({ invoice: i })}>
                    {t("pay.button.record")}
                  </button>
                )}
              </div>
            )}
          />
        )}
      </Card>
      {dialog && (
        <RecordPaymentDialog
          schoolId={schoolId}
          invoice={dialog.invoice}
          payable={payable}
          customers={customers}
          onClose={() => setDialog(null)}
          onSaved={(cents) => {
            setDialog(null);
            setToast(t("pay.hint.recorded", { amount: formatCents(cents) }));
            void load();
          }}
        />
      )}
    </>
  );
}

function RecordPaymentDialog({
  schoolId,
  invoice,
  payable,
  customers,
  onClose,
  onSaved,
}: {
  schoolId: string;
  invoice: Invoice | null;
  payable: Invoice[];
  customers: Customer[];
  onClose: () => void;
  onSaved: (cents: number) => void;
}) {
  const [picked, setPicked] = useState<Invoice>(invoice ?? payable[0]);
  const [amount, setAmount] = useState(() => centsToDollarInput((invoice ?? payable[0]).balance_cents));
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [customerId, setCustomerId] = useState(() => customers.find((c) => c.student_id && c.student_id === picked.student_id)?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function pick(id: string) {
    const next = payable.find((i) => i.id === id);
    if (!next) return;
    setPicked(next);
    setAmount(centsToDollarInput(next.balance_cents));
    setCustomerId(customers.find((c) => c.student_id && c.student_id === next.student_id)?.id ?? "");
  }

  // Parse here so the new balance shows before saving. Typing "12." or "" is just "not ready yet".
  const parsed = useMemo(() => {
    try {
      const cents = parseDollarsToCents(amount);
      return cents > 0 ? { cents, error: null } : { cents: null, error: null };
    } catch (e) {
      return { cents: null, error: amount.trim() ? (e as Error).message : null };
    }
  }, [amount]);
  const tooMuch = parsed.cents !== null && parsed.cents > picked.balance_cents;
  const newBalance = parsed.cents !== null && !tooMuch ? sumCents([picked.balance_cents, -parsed.cents]) : null;

  async function save() {
    if (parsed.cents === null || tooMuch || !customerId) return;
    setBusy(true);
    setErr(null);
    try {
      await recordPayment(supabase, {
        schoolId,
        customerId,
        invoiceId: picked.id,
        studentId: picked.student_id,
        amountCents: parsed.cents,
        method,
        reference,
      });
      onSaved(parsed.cents);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={t("pay.title.record")} onClose={onClose}>
      {err && <ErrorBox error={err} />}
      {invoice ? (
        <p className="muted">
          {picked.doc_number || picked.id.slice(0, 8)} · {picked.student_id ? fullName(picked.students) : "—"} ·{" "}
          {formatCents(picked.balance_cents)}
        </p>
      ) : (
        <div className="field">
          <label htmlFor="pay-invoice">{t("pay.label.invoice")}</label>
          <select id="pay-invoice" value={picked.id} onChange={(e) => pick(e.target.value)}>
            {payable.map((i) => (
              <option key={i.id} value={i.id}>
                {`${i.doc_number || i.id.slice(0, 8)} · ${fullName(i.students)} · ${formatCents(i.balance_cents)}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="pay-customer">{t("pay.label.customer")}</label>
        <select id="pay-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
          <option value="">{t("pay.label.selectCustomer")}</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.display_name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="pay-amount">{t("pay.label.amount")}</label>
        <input
          id="pay-amount"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={Boolean(parsed.error) || tooMuch}
          aria-describedby="pay-amount-hint"
        />
        <div id="pay-amount-hint" className="muted" aria-live="polite">
          {parsed.error ?? (tooMuch ? t("pay.error.tooMuch", { balance: formatCents(picked.balance_cents) }) : null)}
          {newBalance !== null && t("pay.hint.newBalance", { balance: formatCents(newBalance) })}
        </div>
      </div>
      <div className="field">
        <label htmlFor="pay-method">{t("pay.label.method")}</label>
        <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="cash">{t("pay.label.cash")}</option>
          <option value="card">{t("pay.label.card")}</option>
          <option value="check">{t("pay.label.check")}</option>
          <option value="ach">{t("pay.label.ach")}</option>
          <option value="other">{t("pay.label.other")}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="pay-reference">{t("pay.label.reference")}</label>
        <input
          id="pay-reference"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder={t("pay.label.referencePlaceholder")}
        />
      </div>
      <div className="row">
        <button className="btn primary" disabled={busy || !customerId || parsed.cents === null || tooMuch} onClick={() => void save()}>
          {t("pay.button.save")}
        </button>
        <button className="btn" onClick={onClose}>
          {t("pay.button.cancel")}
        </button>
      </div>
    </Modal>
  );
}
