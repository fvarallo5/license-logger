import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { friendly, listCars, markLesson, pendingDrivesPage, profileNames, reassignLesson, schedule } from "../lib/api";
import { perms } from "../lib/perms";
import { fullName, statusTone } from "../lib/format";
import { driveKindLabel, lessonStatusLabel, meetLabel } from "../lib/labels";
import { formatDate, schoolTimeZone } from "../lib/time";
import { useAllMembers } from "../lib/useAllMembers";
import {
  addDays,
  canMark,
  filterLessons,
  fmtDayLabel,
  fmtTime,
  isLive,
  rangeForView,
  sortBoardLessons,
  type BoardView,
  weekStart,
} from "../lib/boardHelpers";
import { enqueueMutation, flushMutationQueue, isNetworkError, isOnline, pendingCount, subscribeOffline } from "../lib/offline";
import { useSchool, useSession } from "../session";
import type { Car, Drive, Lesson, Member } from "../lib/types";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";
import { CalendarMapSplit } from "../components/CalendarMapSplit";
import { useDesktopMedia } from "../lib/theme";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";

export default function BoardPage() {
  const { session } = useSession();
  const current = useSchool();
  const p = perms(current);
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const me = session?.user.id ?? "";
  const { members } = useAllMembers();
  const instructors = useMemo(() => members.filter((m) => m.role === "instructor" || m.role === "owner" || m.role === "admin"), [members]);
  const desktop = useDesktopMedia(900);

  const [view, setView] = useState<BoardView>("today");
  const [anchor, setAnchor] = useState(() => new Date());
  const [instructorFilter, setInstructorFilter] = useState<string>("all");
  const [carFilter, setCarFilter] = useState<string>("all");

  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [cars, setCars] = useState<Car[]>([]);
  const [pending, setPending] = useState<Drive[]>([]);
  const [queueN, setQueueN] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reassign, setReassign] = useState<Lesson | null>(null);
  const [tick, setTick] = useState(0);

  const { from, to } = useMemo(() => rangeForView(view, anchor), [view, anchor]);
  const forceInstructor = p.instructorOnly ? me : null;

  const load = useCallback(async () => {
    setErr(null);
    setLessons(null);
    try {
      const [ls, carRows] = await Promise.all([
        schedule(supabase, schoolId, from, to),
        listCars(supabase, schoolId).catch(() => [] as Car[]),
      ]);
      setLessons(ls);
      setCars(carRows);
      const studentIds = [...new Set(ls.map((l) => l.student_id).filter(Boolean))] as string[];
      const instructorIds = [
        ...new Set([...ls.map((l) => l.instructor_id).filter(Boolean), ...instructors.map((m) => m.user_id)]),
      ] as string[];
      const [prof, studentNames] = await Promise.all([profileNames(supabase, instructorIds), fetchStudentNames(studentIds)]);
      setNames({ ...prof, ...studentNames });
      if (p.reviewDrives) {
        const pd = await pendingDrivesPage(supabase, schoolId, null, 5);
        setPending(pd.rows);
      } else {
        setPending([]);
      }
    } catch (e) {
      setErr(friendly(e));
      setLessons([]);
    }
  }, [schoolId, from, to, p.reviewDrives, instructors]);

  useEffect(() => {
    void load();
  }, [load, tick]);

  useEffect(() => {
    void pendingCount().then(setQueueN);
    return subscribeOffline((d) => setQueueN(d.pending));
  }, []);

  useEffect(() => {
    const onOnline = () => {
      void flushBoardQueue().then(() => {
        setTick((n) => n + 1);
      });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  const filtered = useMemo(() => {
    if (!lessons) return [];
    return sortBoardLessons(
      filterLessons(lessons, {
        instructorId: instructorFilter as "all" | string,
        carId: carFilter as "all" | string,
        forceInstructorId: forceInstructor,
      }),
    );
  }, [lessons, instructorFilter, carFilter, forceInstructor]);

  const live = filtered.find((l) => isLive(l));
  const carName = (id: string | null | undefined) => cars.find((c) => c.id === id)?.name ?? null;

  async function runMark(lesson: Lesson, status: "taught" | "no_show" | "cancelled") {
    setBusyId(lesson.id);
    setErr(null);
    try {
      if (!isOnline()) {
        await enqueueMutation({ type: "mark_lesson", payload: { lessonId: lesson.id, status } });
        setLessons((prev) => prev?.map((l) => (l.id === lesson.id ? { ...l, status } : l)) ?? null);
        setQueueN(await pendingCount());
        return;
      }
      await markLesson(supabase, lesson.id, status);
      setTick((n) => n + 1);
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueMutation({ type: "mark_lesson", payload: { lessonId: lesson.id, status } });
        setLessons((prev) => prev?.map((l) => (l.id === lesson.id ? { ...l, status } : l)) ?? null);
        setQueueN(await pendingCount());
      } else {
        setErr(friendly(e));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function flushBoardQueue() {
    await flushMutationQueue({
      mark_lesson: async (payload) => {
        await markLesson(supabase, String(payload.lessonId), payload.status as "taught" | "no_show" | "cancelled");
      },
      reassign_lesson: async (payload) => {
        await reassignLesson(supabase, String(payload.lessonId), String(payload.instructorId), (payload.carId as string | null) ?? null);
      },
    });
    setQueueN(await pendingCount());
  }

  async function doReassign(lessonId: string, instructorId: string, carId: string | null) {
    setBusyId(lessonId);
    setErr(null);
    try {
      if (!isOnline()) {
        await enqueueMutation({ type: "reassign_lesson", payload: { lessonId, instructorId, carId } });
        setLessons((prev) => prev?.map((l) => (l.id === lessonId ? { ...l, instructor_id: instructorId, car_id: carId } : l)) ?? null);
        setQueueN(await pendingCount());
        setReassign(null);
        return;
      }
      await reassignLesson(supabase, lessonId, instructorId, carId);
      setReassign(null);
      setTick((n) => n + 1);
    } catch (e) {
      const msg = friendly(e);
      if (isNetworkError(e)) {
        await enqueueMutation({ type: "reassign_lesson", payload: { lessonId, instructorId, carId } });
        setQueueN(await pendingCount());
        setReassign(null);
      } else if (/function|PGRST202|not exist|schema cache/i.test(msg)) {
        setErr(t("board.reassign.error.missing"));
      } else {
        setErr(msg);
      }
    } finally {
      setBusyId(null);
    }
  }

  const shift = (n: number) => {
    setAnchor((a) => addDays(a, view === "today" ? n : n * 7));
  };

  const rangeLabel =
    view === "today"
      ? formatDate(anchor, zone, { weekday: "short", month: "short", day: "numeric" })
      : `${formatDate(weekStart(anchor), zone, { month: "short", day: "numeric" })} – ${formatDate(addDays(weekStart(anchor), 6), zone, { month: "short", day: "numeric" })}`;

  return (
    <>
      <PageHeader title={t("board.page.title.main")} desc={p.instructorOnly ? t("board.page.hint.yours") : t("board.page.hint.school")}>
        <div className="board-ph-actions">
          <div className="seg" role="tablist" aria-label={t("board.range.label.tabs")}>
            {(["today", "week"] as BoardView[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
                {v === "today" ? t("board.range.tab.today") : t("board.range.tab.week")}
              </button>
            ))}
          </div>
          <button className="btn board-refresh" onClick={() => setTick((n) => n + 1)} aria-label={t("board.range.label.refresh")}>
            {t("board.range.button.refresh")}
          </button>
          <div className="board-date-nav">
            <button className="btn" aria-label={t("board.range.label.previous")} onClick={() => shift(-1)}>
              ←
            </button>
            <span className="pill light board-date" aria-live="polite">
              {rangeLabel}
            </span>
            <button className="btn" aria-label={t("board.range.label.next")} onClick={() => shift(1)}>
              →
            </button>
            <button className="btn" onClick={() => setAnchor(new Date())}>
              {t("board.range.button.now")}
            </button>
          </div>
        </div>
      </PageHeader>

      {queueN > 0 && (
        <div className="alert warn offline-banner" role="status">
          {queueN === 1 ? t("board.sync.hint.one") : t("board.sync.hint.many", { count: queueN })}
          {isOnline() && (
            <button className="btn sm" onClick={() => void flushBoardQueue().then(() => setTick((n) => n + 1))}>
              {t("board.sync.button.now")}
            </button>
          )}
        </div>
      )}

      {err && <ErrorBox error={err} onRetry={() => setTick((n) => n + 1)} />}

      {lessons && lessons.length >= 0 && (
        <CalendarMapSplit
          schoolId={schoolId}
          lessons={lessons ?? []}
          names={names}
          defaultView="week"
          title={desktop ? t("board.map.title.split") : t("board.map.title.schedule")}
        />
      )}

      {p.reviewDrives && pending.length > 0 && (
        <Card
          title={t("board.pending.title.card")}
          count={pending.length}
          actions={<Link to="/drives">{t("board.pending.button.queue")}</Link>}
        >
          <ul className="board-pending">
            {pending.map((d) => (
              <li key={d.id}>
                <strong>{fullName(d.students)}</strong>
                <span className="muted">
                  {" · "}
                  {driveKindLabel(d.kind)}
                  {" · "}
                  {t("board.pending.hint.minutes", { count: Math.round(d.duration_minutes) })}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="board-filters">
        {!p.instructorOnly && (
          <label htmlFor="board-instructor">
            {t("board.filter.label.instructor")}
            <select
              id="board-instructor"
              aria-label={t("board.filter.label.byInstructor")}
              value={instructorFilter}
              onChange={(e) => setInstructorFilter(e.target.value)}
            >
              <option value="all">{t("board.filter.label.allInstructors")}</option>
              {instructors.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {names[m.user_id] || m.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label htmlFor="board-car">
          {t("board.filter.label.car")}
          <select
            id="board-car"
            aria-label={t("board.filter.label.byCar")}
            value={carFilter}
            onChange={(e) => setCarFilter(e.target.value)}
          >
            <option value="all">{t("board.filter.label.allCars")}</option>
            {cars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.plate ? ` · ${c.plate}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {live && (
        <div className="board-live" aria-live="polite">
          <Badge tone="ok">{t("board.live.label.now")}</Badge>
          <strong>
            {fmtTime(live.start_at, zone)}–{fmtTime(live.end_at, zone)}
          </strong>
          <span>
            {live.student_id ? names[live.student_id] || t("board.card.label.student") : live.name || t("board.card.label.blocked")}
          </span>
          <span className="muted">{names[live.instructor_id] || t("board.card.label.instructor")}</span>
        </div>
      )}

      {lessons === null && !err ? (
        <Loading label={t("board.list.hint.loading")} />
      ) : filtered.length === 0 ? (
        <Empty>
          {forceInstructor ? t("board.empty.hint.you") : t("board.empty.hint.school")}{" "}
          <Link to="/plan">{t("board.empty.button.plan")}</Link>
        </Empty>
      ) : (
        <div className="board-list">
          {filtered.map((l) => {
            const studentLabel =
              l.kind === "blocked"
                ? l.name || t("board.card.label.blocked")
                : l.student_id
                  ? names[l.student_id] || t("board.card.label.student")
                  : t("board.card.label.openSlot");
            const tone = statusTone(l.status === "taught" ? "taught" : l.status);
            return (
              <article
                key={l.id}
                className={`board-card${isLive(l) ? " live" : ""}`}
                aria-label={`${studentLabel} ${fmtTime(l.start_at, zone)}`}
              >
                <div className="board-card-top">
                  <div>
                    <div className="board-time">
                      {view === "week" ? <span className="board-day">{fmtDayLabel(l.start_at, zone)} · </span> : null}
                      {fmtTime(l.start_at, zone)}–{fmtTime(l.end_at, zone)}
                    </div>
                    <h3>{studentLabel}</h3>
                    <p className="muted">
                      {names[l.instructor_id] || t("board.card.label.instructor")}
                      {carName(l.car_id) ? ` · ${carName(l.car_id)}` : ""}
                      {l.meet ? ` · ${meetLabel(l.meet)}` : ""}
                      {l.topic ? ` · ${l.topic}` : ""}
                    </p>
                  </div>
                  <Badge tone={tone}>{lessonStatusLabel(l.status)}</Badge>
                </div>
                <div className="board-actions">
                  {l.student_id && (
                    <Link className="btn sm" to={`/students/${l.student_id}`}>
                      {t("board.card.button.hours")}
                    </Link>
                  )}
                  {canMark(l) && (
                    <>
                      <button className="btn sm primary" disabled={busyId === l.id} onClick={() => void runMark(l, "taught")}>
                        {t("board.card.button.taught")}
                      </button>
                      <button className="btn sm" disabled={busyId === l.id} onClick={() => void runMark(l, "no_show")}>
                        {t("board.card.button.noShow")}
                      </button>
                      <button className="btn sm" disabled={busyId === l.id} onClick={() => void runMark(l, "cancelled")}>
                        {t("board.card.button.cancel")}
                      </button>
                    </>
                  )}
                  {p.manageBoard && canMark(l) && (
                    <button className="btn sm" disabled={busyId === l.id} onClick={() => setReassign(l)}>
                      {t("board.card.button.reassign")}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {reassign && (
        <ReassignModal
          lesson={reassign}
          instructors={instructors}
          cars={cars}
          names={names}
          onClose={() => setReassign(null)}
          onSave={(instructorId, carId) => void doReassign(reassign.id, instructorId, carId)}
        />
      )}
    </>
  );
}

async function fetchStudentNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data } = await supabase.from("students").select("id, first_name, last_name").in("id", ids);
  const out: Record<string, string> = {};
  for (const s of (data ?? []) as { id: string; first_name: string; last_name: string }[]) {
    out[s.id] = `${s.first_name} ${s.last_name}`.trim();
  }
  return out;
}

function ReassignModal({
  lesson,
  instructors,
  cars,
  names,
  onClose,
  onSave,
}: {
  lesson: Lesson;
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  onClose: () => void;
  onSave: (instructorId: string, carId: string | null) => void;
}) {
  const zone = schoolTimeZone(useSchool().schools);
  const [instructorId, setInstructorId] = useState(lesson.instructor_id);
  const [carId, setCarId] = useState(lesson.car_id ?? "");
  return (
    <Modal title={t("board.reassign.title.modal")} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>
        {fmtTime(lesson.start_at, zone)}–{fmtTime(lesson.end_at, zone)}
        {lesson.student_id ? ` · ${names[lesson.student_id] || t("board.card.label.student")}` : ""}
      </p>
      <label className="stack">
        {t("board.reassign.label.instructor")}
        <select value={instructorId} onChange={(e) => setInstructorId(e.target.value)} aria-label={t("board.reassign.label.newInstructor")}>
          {instructors.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {names[m.user_id] || m.user_id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("board.reassign.label.car")}
        <select value={carId} onChange={(e) => setCarId(e.target.value)} aria-label={t("board.reassign.label.car")}>
          <option value="">{t("board.reassign.label.noCar")}</option>
          {cars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ marginTop: 12, gap: 8 }}>
        <button className="btn" onClick={onClose}>
          {t("board.reassign.button.back")}
        </button>
        <button className="btn primary" onClick={() => onSave(instructorId, carId || null)}>
          {t("board.reassign.button.save")}
        </button>
      </div>
      <InfoTip>{t("board.reassign.hint.who")}</InfoTip>
    </Modal>
  );
}
