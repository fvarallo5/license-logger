import { Link } from "react-router-dom";
import { Card } from "../../components/kit/Card";
import { EmptyState } from "../../components/kit/EmptyState";
import { ErrorState } from "../../components/kit/ErrorState";
import { LoadingState } from "../../components/kit/LoadingState";
import { NoticeBanner } from "../../components/kit/NoticeBanner";
import { PageHeader } from "../../components/kit/PageHeader";
import { ProgressBar } from "../../components/kit/ProgressBar";
import { t } from "../../l10n/t";
import { ruleProgress } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import type { Requirement } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";
import { useFamilyStudent } from "../context";

/** Minutes as hours with at most one decimal ("12", "12.5"). */
export function hoursText(minutes: number | null | undefined): string {
  const value = Math.round(((minutes ?? 0) / 60) * 10) / 10;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function Row({ r }: { r: Requirement }) {
  const name = r.label ?? r.key ?? "";
  return (
    <div className="family-req">
      <div className="family-req-head">
        <strong>{name}</strong>
        <span>{t("family.hours.message.row", { have: hoursText(r.credited_minutes), need: hoursText(r.required_minutes) })}</span>
      </div>
      <ProgressBar have={(r.credited_minutes ?? 0) / 60} need={(r.required_minutes ?? 0) / 60} unit="h" label={name} />
      {r.pending_minutes ? (
        <p className="muted family-req-pending">{t("family.hours.message.pending", { hours: hoursText(r.pending_minutes) })}</p>
      ) : null}
    </div>
  );
}

export default function Hours() {
  const { student, name, self } = useFamilyStudent();
  const load = useLoad(() => ruleProgress(supabase, student.id), student.id);
  const data = load.data;
  const waiting = data
    ? [...data.requirements, ...data.stages.flatMap((stage) => stage.requirements)].some((r) => (r.pending_minutes ?? 0) > 0)
    : false;

  return (
    <>
      <PageHeader title={t("family.title.hours")} desc={self ? t("family.hours.descSelf") : t("family.hours.desc", { name })} />
      {load.error ? (
        <ErrorState message={load.error} onRetry={load.reload} />
      ) : load.loading || !data ? (
        <LoadingState />
      ) : !data.rule ? (
        <EmptyState title={t("family.hours.title.noRule")}>{t("family.hours.empty.noRule")}</EmptyState>
      ) : (
        <>
          {data.all_met ? (
            <NoticeBanner>{t("family.hours.message.allMet", { name })}</NoticeBanner>
          ) : data.still_needed.length ? (
            <NoticeBanner tone="warn">
              <strong>{t("family.hours.label.stillNeeded")}</strong> {data.still_needed.join(" · ")}
            </NoticeBanner>
          ) : null}
          {waiting && !self ? (
            <NoticeBanner>
              {t("family.hours.message.waiting")} <Link to="/family/sign">{t("family.hours.button.sign")}</Link>
            </NoticeBanner>
          ) : null}
          <Card title={t("family.hours.title.progress")} count={data.rule.label}>
            {data.requirements.map((r, i) => (
              <Row key={r.key ?? i} r={r} />
            ))}
            {data.stages.map((stage) => (
              <div key={stage.key} className="family-stage">
                <h3>{stage.label}</h3>
                {stage.requirements.map((r, i) => (
                  <Row key={r.key ?? i} r={r} />
                ))}
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
