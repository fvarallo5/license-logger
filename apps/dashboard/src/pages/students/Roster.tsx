import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { allStudentsProgress, profileNames } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { label } from "../../lib/labels";
import {
  ROSTER_PAGE_SIZE,
  ROSTER_STATUSES,
  filterRoster,
  pageCount,
  readRosterFilters,
  writeRosterFilters,
  type RosterFilters,
} from "../../lib/roster";
import { supabase } from "../../lib/supabase";
import { schoolTimeZone } from "../../lib/time";
import type { StudentProgressRow } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";
import { t } from "../../l10n";
import { Avatar } from "../../components/kit/Avatar";
import { DataTable, type DataColumn } from "../../components/kit/DataTable";
import { EmptyState } from "../../components/kit/EmptyState";
import { ErrorState } from "../../components/kit/ErrorState";
import { FilterChips } from "../../components/kit/FilterChips";
import { LoadingState } from "../../components/kit/LoadingState";
import { ProgressBar } from "../../components/kit/ProgressBar";
import { Toolbar } from "../../components/kit/Toolbar";
import { Badge, Card, Pager } from "../../components/ui";
import { useSchool } from "../../session";

const fullName = (row: StudentProgressRow) => `${row.first_name} ${row.last_name}`.trim();
const oneDecimal = (n: number) => (Math.round(Number(n) * 10) / 10).toString();

/** Practice bar with "21 of 30 h" above it, and night hours as a second, thinner bar. */
function ProgressCell({ row }: { row: StudentProgressRow }) {
  const have = Number(row.practice_hours);
  const need = Number(row.hour_goal);
  const nightHave = Number(row.night_hours);
  const nightNeed = Number(row.night_goal);
  const nightPct = nightNeed > 0 ? Math.min(100, Math.round((nightHave / nightNeed) * 100)) : 100;
  return (
    <div className="roster-progress">
      <span className="num">{t("students.roster.hint.progress", { have: oneDecimal(have), need: oneDecimal(need) })}</span>
      <ProgressBar have={have} need={need} unit="h" label={t("students.roster.label.practiceHours")} />
      <div
        className="bar thin"
        role="progressbar"
        aria-label={t("students.roster.hint.nightBar", { have: oneDecimal(nightHave), need: oneDecimal(nightNeed) })}
        aria-valuenow={nightPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${nightPct}%` }} />
      </div>
    </div>
  );
}

function WaitingPill({ count }: { count: number }) {
  return count > 0 ? <Badge tone="warn">{t("students.roster.label.toSign", { count })}</Badge> : <span className="muted">—</span>;
}

export function Roster({ schoolId, canAdd, onAdd }: { schoolId: string; canAdd: boolean; onAdd: () => void }) {
  const zone = schoolTimeZone(useSchool().schools);
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = readRosterFilters(params);
  const load = useLoad(() => allStudentsProgress(supabase, schoolId), schoolId);
  const [names, setNames] = useState<Record<string, string>>({});
  const rows = load.data;

  const instructorIds = useMemo(
    () => [...new Set((rows ?? []).map((row) => row.instructor_id).filter((id): id is string => Boolean(id)))],
    [rows],
  );
  useEffect(() => {
    let live = true;
    profileNames(supabase, instructorIds)
      .then((found) => {
        if (live) setNames(found);
      })
      .catch(() => {
        if (live) setNames({});
      });
    return () => {
      live = false;
    };
  }, [instructorIds]);
  const instructorName = (id: string | null) =>
    id ? names[id] || t("students.roster.label.unnamedInstructor") : t("students.roster.label.unassigned");

  function change(patch: Partial<RosterFilters>) {
    setParams(writeRosterFilters(params, patch), { replace: true });
  }

  const matched = filterRoster(rows ?? [], filters);
  const pages = pageCount(matched.length);
  const page = Math.min(filters.page, pages);
  const shown = matched.slice((page - 1) * ROSTER_PAGE_SIZE, page * ROSTER_PAGE_SIZE);

  const columns: DataColumn<StudentProgressRow>[] = [
    {
      id: "student",
      header: t("students.roster.column.student"),
      cell: (row) => (
        <span className="roster-who">
          <Avatar name={fullName(row)} />
          <Link to={`/students/${row.student_id}`}>{fullName(row)}</Link>
        </span>
      ),
    },
    { id: "instructor", header: t("students.roster.column.instructor"), cell: (row) => instructorName(row.instructor_id) },
    { id: "progress", header: t("students.roster.column.progress"), cell: (row) => <ProgressCell row={row} /> },
    { id: "waiting", header: t("students.roster.column.waiting"), cell: (row) => <WaitingPill count={Number(row.pending_drives)} /> },
    { id: "lastDrive", header: t("students.roster.column.lastDrive"), cell: (row) => fmtDate(row.last_drive_at, zone) },
  ];

  let body;
  if (load.error) body = <ErrorState message={load.error} onRetry={load.reload} />;
  else if (load.loading || rows === null) body = <LoadingState />;
  else if (!rows.length)
    body = (
      <EmptyState
        title={t("students.roster.title.empty")}
        action={
          canAdd ? (
            <button type="button" className="btn primary" onClick={onAdd}>
              {t("students.add.button.open")}
            </button>
          ) : undefined
        }
      >
        {t("students.roster.hint.empty")}
      </EmptyState>
    );
  else if (!matched.length)
    body = (
      <EmptyState
        title={t("students.roster.title.noMatch")}
        action={
          <button
            type="button"
            className="btn"
            onClick={() => setParams(writeRosterFilters(params, { q: "", instructor: "", status: "", waiting: false }), { replace: true })}
          >
            {t("students.roster.button.clear")}
          </button>
        }
      >
        {t("students.roster.hint.noMatch")}
      </EmptyState>
    );
  else
    body = (
      <>
        <DataTable
          rows={shown}
          columns={columns}
          rowId={(row) => row.student_id}
          rowName={fullName}
          hideCaption
          caption={t("students.roster.title.card")}
          rowMenu={(row) => [{ id: "open", label: t("students.roster.button.open"), onSelect: () => nav(`/students/${row.student_id}`) }]}
          cardRender={(row) => (
            <div className="roster-card">
              <span className="roster-who">
                <Avatar name={fullName(row)} />
                <Link to={`/students/${row.student_id}`}>{fullName(row)}</Link>
                {Number(row.pending_drives) > 0 ? <WaitingPill count={Number(row.pending_drives)} /> : null}
              </span>
              <ProgressCell row={row} />
            </div>
          )}
        />
        <Pager
          page={page - 1}
          hasPrev={page > 1}
          hasNext={page < pages}
          onPrev={() => change({ page: page - 1 })}
          onNext={() => change({ page: page + 1 })}
        />
      </>
    );

  return (
    <Card
      title={t("students.roster.title.card")}
      count={load.loading || rows === null ? "" : t("students.roster.hint.count", { count: matched.length })}
    >
      <Toolbar label={t("students.roster.label.filters")}>
        <label className="kit-field">
          <span>{t("students.roster.label.search")}</span>
          <input
            type="search"
            value={filters.q}
            placeholder={t("students.roster.hint.searchPlaceholder")}
            onChange={(e) => change({ q: e.target.value })}
          />
        </label>
        <label className="kit-field">
          <span>{t("students.roster.label.instructor")}</span>
          <select value={filters.instructor} onChange={(e) => change({ instructor: e.target.value })}>
            <option value="">{t("students.roster.label.anyInstructor")}</option>
            {instructorIds.map((id) => (
              <option key={id} value={id}>
                {instructorName(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="kit-field">
          <span>{t("students.roster.label.status")}</span>
          <select value={filters.status} onChange={(e) => change({ status: e.target.value as RosterFilters["status"] })}>
            <option value="">{t("students.roster.label.anyStatus")}</option>
            {ROSTER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {label("rosterStatus", status)}
              </option>
            ))}
          </select>
        </label>
        <FilterChips
          label={t("students.roster.label.quickFilters")}
          chips={[{ id: "waiting", label: t("students.roster.label.hasWaiting"), selected: filters.waiting }]}
          onToggle={() => change({ waiting: !filters.waiting })}
        />
      </Toolbar>
      {body}
    </Card>
  );
}
