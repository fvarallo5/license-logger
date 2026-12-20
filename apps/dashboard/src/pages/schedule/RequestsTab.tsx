import { useState } from "react";
import { DataTable, type DataColumn } from "../../components/kit/DataTable";
import { Empty, ErrorBox, Loading } from "../../components/ui";
import { t } from "../../l10n";
import { acceptReservation, declineReservation, friendly } from "../../lib/api";
import { lessonKindLabel, meetLabel } from "../../lib/labels";
import { formatDateTime } from "../../lib/time";
import { supabase } from "../../lib/supabase";
import type { Reservation } from "../../lib/types";
import { DeclineDialog } from "./dialogs";

export function RequestsTab({
  rows,
  names,
  zone,
  error,
  onReload,
}: {
  rows: Reservation[] | null;
  names: Record<string, string>;
  zone: string;
  error: string | null;
  onReload: () => void;
}) {
  const [declineId, setDeclineId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(error);

  async function accept(id: string) {
    setErr(null);
    try {
      await acceptReservation(supabase, id);
      onReload();
    } catch (failure) {
      setErr(friendly(failure));
    }
  }

  const columns: DataColumn<Reservation>[] = [
    {
      id: "when",
      header: t("schedule.requests.column.when"),
      sortValue: (row) => row.start_at,
      cell: (row) => formatDateTime(row.start_at, zone),
    },
    {
      id: "student",
      header: t("schedule.requests.column.student"),
      sortValue: (row) => names[row.student_id] ?? "",
      cell: (row) => names[row.student_id] || t("board.card.label.student"),
    },
    {
      id: "instructor",
      header: t("schedule.requests.column.instructor"),
      sortValue: (row) => names[row.instructor_id] ?? "",
      cell: (row) => names[row.instructor_id] || t("board.card.label.instructor"),
    },
    {
      id: "meet",
      header: t("schedule.requests.column.meet"),
      cell: (row) => `${meetLabel(row.meet)} · ${lessonKindLabel(row.kind)}`,
    },
    {
      id: "actions",
      header: t("schedule.requests.column.actions"),
      cell: (row) => (
        <span className="sched-panel-actions">
          <button type="button" className="btn sm primary" onClick={() => void accept(row.id)}>
            {t("plan.requests.button.accept")}
          </button>
          <button type="button" className="btn sm" onClick={() => setDeclineId(row.id)}>
            {t("plan.requests.button.decline")}
          </button>
        </span>
      ),
    },
  ];

  return (
    <>
      {err ? <ErrorBox error={err} onRetry={onReload} /> : null}
      {rows === null && !err ? <Loading label={t("plan.template.hint.loading")} /> : null}
      {rows && rows.length === 0 ? <Empty>{t("schedule.requests.hint.empty")}</Empty> : null}
      {rows && rows.length > 0 ? (
        <DataTable
          rows={rows}
          columns={columns}
          rowId={(row) => row.id}
          rowName={(row) => names[row.student_id] || t("board.card.label.student")}
          caption={t("schedule.requests.hint.desc")}
          cardRender={(row) => (
            <div>
              <strong>{names[row.student_id] || t("board.card.label.student")}</strong>
              <p>{formatDateTime(row.start_at, zone)}</p>
              <p>{names[row.instructor_id] || t("board.card.label.instructor")}</p>
              <div className="sched-panel-actions">
                <button type="button" className="btn sm primary" onClick={() => void accept(row.id)}>
                  {t("plan.requests.button.accept")}
                </button>
                <button type="button" className="btn sm" onClick={() => setDeclineId(row.id)}>
                  {t("plan.requests.button.decline")}
                </button>
              </div>
            </div>
          )}
        />
      ) : null}
      {declineId ? (
        <DeclineDialog
          onClose={() => setDeclineId(null)}
          onSave={async (reason) => {
            await declineReservation(supabase, declineId, reason);
            setDeclineId(null);
            onReload();
          }}
        />
      ) : null}
    </>
  );
}
