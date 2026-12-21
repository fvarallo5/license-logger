import { Card } from "../../components/kit/Card";
import { EmptyState } from "../../components/kit/EmptyState";
import { ErrorState } from "../../components/kit/ErrorState";
import { InfoTip } from "../../components/kit/InfoTip";
import { LoadingState } from "../../components/kit/LoadingState";
import { PageHeader } from "../../components/kit/PageHeader";
import { StatusPill } from "../../components/kit/StatusPill";
import { t } from "../../l10n/t";
import { familyInvoices } from "../../lib/api";
import { formatCents, sumCents } from "../../lib/money";
import { supabase } from "../../lib/supabase";
import { formatDate } from "../../lib/time";
import { useLoad } from "../../lib/useLoad";
import { useFamilyStudent } from "../context";

export default function Billing() {
  const { student, name, zone } = useFamilyStudent();
  const load = useLoad(() => familyInvoices(supabase, student.id), student.id);
  const rows = load.data ?? [];
  const owed = sumCents(rows.filter((row) => row.status !== "void").map((row) => row.balance_cents));

  return (
    <>
      <PageHeader
        title={t("family.title.billing")}
        desc={t("family.billing.desc", { name })}
        info={<InfoTip>{t("family.billing.hint.readOnly")}</InfoTip>}
      />
      {load.error ? (
        <ErrorState message={load.error} onRetry={load.reload} />
      ) : load.loading || !load.data ? (
        <LoadingState />
      ) : !rows.length ? (
        <EmptyState title={t("family.billing.title.empty")}>{t("family.billing.empty.body", { name })}</EmptyState>
      ) : (
        <Card title={t("family.billing.title.invoices")} count={t("family.billing.message.owed", { amount: formatCents(owed) })}>
          <div className="table-wrap">
            <table className="family-table">
              <thead>
                <tr>
                  <th scope="col">{t("family.billing.column.invoice")}</th>
                  <th scope="col">{t("family.billing.column.date")}</th>
                  <th scope="col">{t("family.billing.column.status")}</th>
                  <th scope="col" className="num">
                    {t("family.billing.column.total")}
                  </th>
                  <th scope="col" className="num">
                    {t("family.billing.column.balance")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("family.billing.column.invoice")}>{row.doc_number || t("family.billing.label.noNumber")}</td>
                    <td data-label={t("family.billing.column.date")}>{formatDate(row.txn_date, zone)}</td>
                    <td data-label={t("family.billing.column.status")}>
                      <StatusPill group="invoiceStatus" code={row.status} />
                    </td>
                    <td data-label={t("family.billing.column.total")} className="num">
                      {formatCents(row.total_cents)}
                    </td>
                    <td data-label={t("family.billing.column.balance")} className="num">
                      {formatCents(row.balance_cents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
