import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { computeInstructorPay, friendly, profileNames, type InstructorPay } from "../lib/api";
import { formatCents } from "../lib/money";
import { downloadText, instructorPayCsv } from "../lib/payCsv";
import { periodFor, type PeriodKind } from "../lib/payPeriod";
import { schoolTimeZone } from "../lib/time";
import { useSchool } from "../session";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { FilterChips } from "../components/kit/FilterChips";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "../components/ui";

export default function PayoutsPage() {
  const current = useSchool();
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const [kind, setKind] = useState<PeriodKind>("thisMonth");
  const [period, setPeriod] = useState(() => periodFor("thisMonth", new Date(), zone));
  const [data, setData] = useState<InstructorPay | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  const { from, to } = period;
  const load = useCallback(async () => {
    setErr(null);
    if (!from || !to || from > to) return;
    try {
      const pay = await computeInstructorPay(supabase, schoolId, from, to);
      setData(pay);
      setNames(
        await profileNames(
          supabase,
          pay.rows.map((r) => r.instructor_id),
        ),
      );
    } catch (e) {
      setErr(friendly(e));
      setData({ rows: [], total_cents: 0 });
    }
  }, [schoolId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  function choose(next: PeriodKind) {
    setKind(next);
    if (next !== "custom") setPeriod(periodFor(next, new Date(), zone));
  }

  const chips = [
    { id: "thisWeek", label: t("payouts.period.thisWeek"), selected: kind === "thisWeek" },
    { id: "lastWeek", label: t("payouts.period.lastWeek"), selected: kind === "lastWeek" },
    { id: "thisMonth", label: t("payouts.period.thisMonth"), selected: kind === "thisMonth" },
    { id: "custom", label: t("payouts.period.custom"), selected: kind === "custom" },
  ];
  const isCustom = kind === "custom";
  const name = (id: string) => names[id] ?? id.slice(0, 8);

  return (
    <>
      <PageHeader
        title={t("shell.title.instructorPay")}
        desc={t("payouts.hint.subtitle")}
        info={
          <InfoTip>
            {t("payouts.hint.rates")} {t("payouts.hint.totals")} {t("payouts.hint.history")}
          </InfoTip>
        }
      >
        <button
          className="btn"
          disabled={!data?.rows.length}
          onClick={() => data && downloadText(t("payouts.file.name", { from, to }), instructorPayCsv(data.rows, names, data.total_cents))}
        >
          {t("payouts.button.export")}
        </button>
      </PageHeader>
      <FilterChips chips={chips} onToggle={(id) => choose(id as PeriodKind)} label={t("payouts.label.period")} />
      {isCustom && (
        <div className="row">
          <div className="field">
            <label htmlFor="pay-from">{t("payouts.label.from")}</label>
            <input id="pay-from" type="date" value={from} onChange={(e) => setPeriod({ from: e.target.value, to })} />
          </div>
          <div className="field">
            <label htmlFor="pay-to">{t("payouts.label.to")}</label>
            <input id="pay-to" type="date" value={to} onChange={(e) => setPeriod({ from, to: e.target.value })} />
          </div>
        </div>
      )}
      {err && <ErrorBox error={err} onRetry={load} />}
      <Card title={t("payouts.title.period")} count={data ? formatCents(data.total_cents) : undefined}>
        {data === null ? (
          <Loading />
        ) : !data.rows.length ? (
          <Empty>{t("payouts.message.empty")}</Empty>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <caption className="sr-only">{t("payouts.table.caption")}</caption>
              <thead>
                <tr>
                  <th>{t("payouts.column.instructor")}</th>
                  <th className="num">{t("payouts.column.hours")}</th>
                  <th className="num">{t("payouts.column.rate")}</th>
                  <th className="num">{t("payouts.column.amount")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.instructor_id}>
                    <td>{name(r.instructor_id)}</td>
                    <td className="num">{r.hours.toFixed(2)}</td>
                    <td className="num">{formatCents(r.rate_cents)}</td>
                    <td className="num">{formatCents(r.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t("payouts.row.total")}</th>
                  <td />
                  <td />
                  <td className="num">
                    <strong>{formatCents(data.total_cents)}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
