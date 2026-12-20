import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SidePanel } from "../../components/kit/SidePanel";
import { Badge, Progress } from "../../components/ui";
import { t } from "../../l10n";
import { friendly, ruleProgress } from "../../lib/api";
import { lessonKindLabel, lessonStatusLabel, meetLabel } from "../../lib/labels";
import { canMark } from "../../lib/boardHelpers";
import { blockReason, isBlocked } from "../../lib/scheduleView";
import { formatTime } from "../../lib/time";
import { supabase } from "../../lib/supabase";
import type { Car, Lesson, Lot, Member, RuleProgress } from "../../lib/types";
import { ReassignDialog } from "./dialogs";

export function LessonPanel({
  lesson,
  names,
  cars,
  lots,
  instructors,
  zone,
  canReassign,
  busy,
  onMark,
  onReassign,
}: {
  lesson: Lesson | null;
  names: Record<string, string>;
  cars: Car[];
  lots: Lot[];
  instructors: Member[];
  zone: string;
  canReassign: boolean;
  busy: boolean;
  onMark: (status: "taught" | "no_show" | "cancelled") => void;
  onReassign: (instructorId: string, carId: string | null) => void;
}) {
  const [progress, setProgress] = useState<RuleProgress | null>(null);
  const [reassignOpen, setReassignOpen] = useState(false);
  const studentId = lesson?.student_id ?? "";

  useEffect(() => {
    if (!studentId) {
      setProgress(null);
      return;
    }
    let live = true;
    ruleProgress(supabase, studentId)
      .then((row) => {
        if (live) setProgress(row);
      })
      .catch((error: unknown) => {
        if (live) setProgress(null);
        void friendly(error);
      });
    return () => {
      live = false;
    };
  }, [studentId]);

  if (!lesson) return null;
  const blocked = isBlocked(lesson);
  const title = blocked ? lessonKindLabel("blocked") : names[lesson.student_id ?? ""] || t("board.card.label.student");
  const reason = blockReason(lesson.name, lessonKindLabel("blocked"));
  const car = cars.find((item) => item.id === lesson.car_id);
  const lot = lots.find((item) => item.id === lesson.lot_id) ?? lots.find((item) => item.is_default);
  const meet = lesson.meet === "pickup" && lesson.pickup ? `${meetLabel(lesson.meet)} · ${lesson.pickup}` : meetLabel(lesson.meet);
  const total = progress?.requirements.find((item) => item.key === "total") ?? progress?.requirements[0];
  const have = (total?.credited_minutes ?? 0) / 60;
  const need = (total?.required_minutes ?? 0) / 60;

  return (
    <SidePanel id="lesson" title={title}>
      <p>
        {formatTime(lesson.start_at, zone)} – {formatTime(lesson.end_at, zone)}
      </p>
      <Badge tone={lesson.status === "taught" ? "ok" : "info"}>
        {blocked ? lessonKindLabel("blocked") : lessonStatusLabel(lesson.status)}
      </Badge>
      {blocked && reason ? <p>{reason}</p> : null}
      {!blocked && total ? (
        <div>
          <p>{t("schedule.panel.label.hours")}</p>
          <Progress have={have} need={need} label={t("schedule.panel.label.hours")} />
        </div>
      ) : null}
      <p>
        {t("schedule.panel.label.meet")}: {lot && lesson.meet !== "pickup" ? `${meet} · ${lot.name}` : meet}
      </p>
      <p>
        {t("board.card.label.instructor")}: {names[lesson.instructor_id] || t("board.card.label.instructor")}
      </p>
      <p>
        {t("schedule.panel.label.car")}: {car?.name || t("plan.book.label.noCar")}
      </p>
      {lesson.notes ? (
        <p>
          {t("schedule.panel.label.notes")}: {lesson.notes}
        </p>
      ) : null}
      <div className="sched-panel-actions">
        {canMark(lesson) ? (
          <>
            <button type="button" className="btn primary" disabled={busy} onClick={() => onMark("taught")}>
              {t("schedule.panel.button.taught")}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => onMark("no_show")}>
              {t("board.card.button.noShow")}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => onMark("cancelled")}>
              {t("board.card.button.cancel")}
            </button>
          </>
        ) : null}
        {canReassign && canMark(lesson) ? (
          <button type="button" className="btn" disabled={busy} onClick={() => setReassignOpen(true)}>
            {t("board.card.button.reassign")}
          </button>
        ) : null}
        {lesson.student_id ? (
          <Link className="btn" to={`/students/${lesson.student_id}`}>
            {t("schedule.panel.button.student")}
          </Link>
        ) : null}
      </div>
      {reassignOpen ? (
        <ReassignDialog
          instructors={instructors}
          cars={cars}
          names={names}
          instructorId={lesson.instructor_id}
          carId={lesson.car_id ?? null}
          onClose={() => setReassignOpen(false)}
          onSave={(instructorId, carId) => {
            setReassignOpen(false);
            onReassign(instructorId, carId);
          }}
        />
      ) : null}
    </SidePanel>
  );
}
