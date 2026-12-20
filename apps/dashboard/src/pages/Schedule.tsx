import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/ui";
import { t } from "../l10n";
import { friendly, listReservations, profileNames, studentNames } from "../lib/api";
import { perms } from "../lib/perms";
import { sortByStart } from "../lib/scheduleView";
import { supabase } from "../lib/supabase";
import { schoolTimeZone } from "../lib/time";
import { useSchool } from "../session";
import type { Reservation } from "../lib/types";
import { AvailabilityTab } from "./schedule/AvailabilityTab";
import { CalendarTab } from "./schedule/CalendarTab";
import { RequestsTab } from "./schedule/RequestsTab";

function requestWindow(): { from: Date; to: Date } {
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  const to = new Date();
  to.setFullYear(to.getFullYear() + 1);
  return { from, to };
}

export default function SchedulePage() {
  const current = useSchool();
  const rights = perms(current);
  const zone = schoolTimeZone(current.schools);
  const [params] = useSearchParams();
  const tab = params.get("tab") === "requests" || params.get("tab") === "availability" ? params.get("tab") : "calendar";
  const [requests, setRequests] = useState<Reservation[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!rights.manageBoard) {
      setRequests([]);
      return;
    }
    let live = true;
    const { from, to } = requestWindow();
    listReservations(supabase, current.school_id, from, to)
      .then(async (rows) => {
        if (!live) return;
        const open = sortByStart(rows.filter((row) => row.status === "requested"));
        setRequests(open);
        const [students, instructors] = await Promise.all([
          studentNames(supabase, current.school_id).catch(() => ({})),
          profileNames(
            supabase,
            open.map((row) => row.instructor_id),
          ).catch(() => ({})),
        ]);
        if (live) setNames({ ...students, ...instructors });
      })
      .catch((error: unknown) => {
        if (!live) return;
        setErr(friendly(error));
        setRequests([]);
      });
    return () => {
      live = false;
    };
  }, [current.school_id, rights.manageBoard, tick]);

  const desc =
    tab === "requests"
      ? t("schedule.requests.hint.desc")
      : tab === "availability"
        ? t("schedule.availability.hint.desc")
        : rights.instructorOnly
          ? t("schedule.page.hint.mine")
          : t("schedule.page.hint.school");
  const count = requests?.length ?? 0;

  return (
    <>
      <PageHeader title={t("schedule.page.title.main")} desc={desc} badges={count > 0 ? { "schedule-requests": count } : undefined} />
      {tab === "requests" ? (
        <RequestsTab rows={requests} names={names} zone={zone} error={err} onReload={reload} />
      ) : tab === "availability" ? (
        <AvailabilityTab />
      ) : (
        <CalendarTab />
      )}
    </>
  );
}
