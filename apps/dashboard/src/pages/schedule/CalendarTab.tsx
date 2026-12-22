import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Toolbar } from "../../components/kit/Toolbar";
import { Empty, ErrorBox, Loading } from "../../components/ui";
import { t } from "../../l10n";
import { addBlock, bookLesson, friendly, listCars, listLots, profileNames, schedule, studentNames, studentsPage } from "../../lib/api";
import { filterLessons } from "../../lib/boardHelpers";
import { perms } from "../../lib/perms";
import { laneColor, rangeFor, rangeLabel, shiftDay, sortByStart, zoneDay, type CalView, type ZoneDay } from "../../lib/scheduleView";
import { supabase } from "../../lib/supabase";
import { useDesktopMedia } from "../../lib/theme";
import { schoolTimeZone } from "../../lib/time";
import { useAllMembers } from "../../lib/useAllMembers";
import { useSchool, useSession } from "../../session";
import type { Car, Lesson, Lot, StudentProgressRow } from "../../lib/types";
import { TaughtSkillsDialog } from "../../components/SkillPicker";
import { BlockDialog, BookDialog, SlotChoiceDialog } from "./dialogs";
import { ScheduleGrid, type Lane } from "./grids";
import { LessonPanel } from "./LessonPanel";
import { useLessonActions } from "./lessonActions";

const LessonMap = lazy(() => import("../../components/LessonMap").then((mod) => ({ default: mod.LessonMap })));

function readView(value: string | null): CalView {
  if (value === "week" || value === "month") return value;
  return "day";
}

export function CalendarTab() {
  const { session } = useSession();
  const current = useSchool();
  const rights = perms(current);
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const me = session?.user.id ?? "";
  const desktop = useDesktopMedia(900);
  const { members, loading: membersLoading } = useAllMembers();
  const [params, setParams] = useSearchParams();
  const view = readView(params.get("view"));
  const [day, setDay] = useState<ZoneDay>(() => zoneDay(new Date(), zone));
  const [instructorId, setInstructorId] = useState("all");
  const [taught, setTaught] = useState<Lesson | null>(null);
  const [carId, setCarId] = useState("all");
  const [mapOn, setMapOn] = useState(desktop);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [students, setStudents] = useState<StudentProgressRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ instructorId: string; start: string; end: string } | null>(null);
  const [slotMode, setSlotMode] = useState<"choose" | "book" | "block" | null>(null);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const actions = useLessonActions(reload, setLessons);
  const { from, to } = useMemo(() => rangeFor(view, day, zone), [view, day, zone]);
  const staff = useMemo(
    () => members.filter((member) => member.role === "instructor" || member.role === "owner" || member.role === "admin"),
    [members],
  );

  useEffect(() => {
    setMapOn(desktop);
  }, [desktop]);

  useEffect(() => {
    let live = true;
    setLoadErr(null);
    Promise.all([
      schedule(supabase, schoolId, from, to),
      listCars(supabase, schoolId).catch(() => [] as Car[]),
      listLots(supabase, schoolId).catch(() => [] as Lot[]),
      studentsPage(supabase, schoolId, null, 100).catch(() => ({ rows: [] as StudentProgressRow[], next: null })),
      studentNames(supabase, schoolId).catch(() => ({})),
    ])
      .then(async ([rows, carRows, lotRows, studentPage, studentNameRows]) => {
        if (!live) return;
        setLessons(rows);
        setCars(carRows);
        setLots(lotRows);
        setStudents(studentPage.rows);
        const ids = [...new Set([...rows.map((row) => row.instructor_id), ...staff.map((member) => member.user_id)].filter(Boolean))];
        const prof = await profileNames(supabase, ids);
        if (!live) return;
        setNames({ ...studentNameRows, ...prof });
      })
      .catch((error: unknown) => {
        if (!live) return;
        setLoadErr(friendly(error));
        setLessons([]);
      });
    return () => {
      live = false;
    };
  }, [schoolId, from, to, tick, staff]);

  const filtered = useMemo(
    () =>
      sortByStart(
        filterLessons(lessons ?? [], {
          instructorId,
          carId,
          forceInstructorId: rights.instructorOnly ? me : null,
        }),
      ),
    [lessons, instructorId, carId, rights.instructorOnly, me],
  );

  const lanes: Lane[] = useMemo(() => {
    const source = rights.instructorOnly ? staff.filter((member) => member.user_id === me) : staff;
    const picked = instructorId === "all" ? source : source.filter((member) => member.user_id === instructorId);
    const rows = picked.length ? picked : staff.filter((member) => member.user_id === me);
    return rows.map((member, index) => ({
      id: member.user_id,
      name: names[member.user_id] || t("board.card.label.instructor"),
      color: laneColor(index),
    }));
  }, [staff, rights.instructorOnly, me, instructorId, names]);

  const lessonId = params.get("panel") === "lesson" ? params.get("lesson") : null;
  const selected = filtered.find((lesson) => lesson.id === lessonId) ?? lessons?.find((lesson) => lesson.id === lessonId) ?? null;

  function setView(next: CalView) {
    const query = new URLSearchParams(params);
    if (next === "day") query.delete("view");
    else query.set("view", next);
    setParams(query, { replace: true });
  }

  function openLesson(lesson: Lesson) {
    const query = new URLSearchParams(params);
    query.set("panel", "lesson");
    query.set("lesson", lesson.id);
    setParams(query);
  }

  function openSlot(instructor: string, start: string, end: string) {
    const who = instructor || (rights.instructorOnly ? me : instructorId !== "all" ? instructorId : lanes[0]?.id || me);
    setSlot({ instructorId: who, start, end });
    setSlotMode("choose");
  }

  const label = rangeLabel(view, day, zone, (start, end) => t("schedule.range.label.span", { start, end }));
  const err = loadErr || actions.err;

  return (
    <>
      <Toolbar label={t("schedule.toolbar.label")}>
        <button type="button" className="btn" onClick={() => setDay(zoneDay(new Date(), zone))}>
          {t("cal.button.today")}
        </button>
        <button
          type="button"
          className="btn"
          aria-label={t("schedule.range.label.back")}
          onClick={() => setDay((currentDay) => shiftDay(currentDay, view, -1, zone))}
        >
          {t("schedule.range.label.back")}
        </button>
        <span className="sched-range" aria-live="polite">
          {label}
        </span>
        <button
          type="button"
          className="btn"
          aria-label={t("schedule.range.label.forward")}
          onClick={() => setDay((currentDay) => shiftDay(currentDay, view, 1, zone))}
        >
          {t("schedule.range.label.forward")}
        </button>
        <div className="seg" role="tablist" aria-label={t("cal.label.range")}>
          {(["day", "week", "month"] as CalView[]).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={view === item}
              className={view === item ? "on" : ""}
              onClick={() => setView(item)}
            >
              {item === "day" ? t("cal.tab.day") : item === "week" ? t("cal.tab.week") : t("cal.tab.month")}
            </button>
          ))}
        </div>
        {!rights.instructorOnly ? (
          <label>
            {t("board.filter.label.instructor")}
            <select
              aria-label={t("board.filter.label.byInstructor")}
              value={instructorId}
              onChange={(event) => setInstructorId(event.target.value)}
            >
              <option value="all">{t("board.filter.label.allInstructors")}</option>
              {staff.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {names[member.user_id] || member.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          {t("board.filter.label.car")}
          <select aria-label={t("board.filter.label.byCar")} value={carId} onChange={(event) => setCarId(event.target.value)}>
            <option value="all">{t("board.filter.label.allCars")}</option>
            {cars.map((car) => (
              <option key={car.id} value={car.id}>
                {car.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`btn${mapOn ? " primary" : ""}`} aria-pressed={mapOn} onClick={() => setMapOn((value) => !value)}>
          {t("schedule.toolbar.label.map")}
        </button>
      </Toolbar>

      {actions.queueN > 0 ? (
        <div className="alert warn" role="status">
          {actions.queueN === 1 ? t("board.sync.hint.one") : t("board.sync.hint.many", { count: actions.queueN })}
          {typeof navigator === "undefined" || navigator.onLine ? (
            <button type="button" className="btn sm" onClick={() => void actions.flush().then(reload)}>
              {t("board.sync.button.now")}
            </button>
          ) : null}
        </div>
      ) : null}
      {err ? <ErrorBox error={err} onRetry={reload} /> : null}
      {((lessons === null && !err) || membersLoading) && !err ? <Loading label={t("cal.message.loadingCalendar")} /> : null}
      {lessons && !membersLoading && lanes.length === 0 ? <Empty>{t("schedule.empty.hint.none")}</Empty> : null}
      {lessons && !membersLoading && lanes.length > 0 ? (
        <div className={mapOn ? "sched-split" : "sched-split is-map-off"} data-testid={mapOn ? "calendar-map-split" : undefined}>
          <ScheduleGrid
            view={view}
            day={day}
            zone={zone}
            lessons={filtered}
            lanes={lanes}
            names={names}
            onOpen={openLesson}
            onEmpty={openSlot}
            onHover={setHoverId}
            onPickDay={(next) => {
              setDay(next);
              setView("day");
            }}
          />
          {mapOn ? (
            <Suspense fallback={<Loading label={t("cal.message.loadingMap")} />}>
              <LessonMap
                lessons={filtered}
                lots={lots}
                names={names}
                selectedId={hoverId ?? selected?.id ?? null}
                onSelect={(id) => {
                  const lesson = filtered.find((row) => row.id === id);
                  if (lesson) openLesson(lesson);
                }}
                layoutKey={view}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}

      <LessonPanel
        lesson={selected}
        names={names}
        cars={cars}
        lots={lots}
        instructors={staff}
        zone={zone}
        canReassign={rights.manageBoard}
        busy={actions.busyId === selected?.id}
        onMark={(status) => {
          if (!selected) return;
          if (status === "taught") {
            actions.setErr(null);
            setTaught(selected);
            return;
          }
          void actions.mark(selected, status, [], zone);
        }}
        onReassign={(nextInstructor, nextCar) => {
          if (selected) void actions.reassign(selected.id, nextInstructor, nextCar);
        }}
      />

      {slot && slotMode === "choose" ? (
        <SlotChoiceDialog
          start={slot.start}
          zone={zone}
          onClose={() => setSlotMode(null)}
          onBook={() => setSlotMode("book")}
          onBlock={() => setSlotMode("block")}
        />
      ) : null}
      {slot && slotMode === "book" ? (
        <BookDialog
          students={students}
          instructors={rights.instructorOnly ? staff.filter((member) => member.user_id === me) : staff}
          cars={cars}
          names={names}
          zone={zone}
          start={slot.start}
          end={slot.end}
          instructorId={slot.instructorId}
          lockInstructor={rights.instructorOnly}
          onClose={() => setSlotMode(null)}
          onSave={async (fields) => {
            try {
              await bookLesson(supabase, {
                schoolId,
                studentId: fields.studentId,
                instructorId: fields.instructorId,
                start: fields.start,
                end: fields.end,
                meet: fields.meet,
                carId: fields.carId,
              });
              setSlotMode(null);
              reload();
            } catch (error) {
              actions.setErr(friendly(error));
            }
          }}
        />
      ) : null}
      {slot && slotMode === "block" ? (
        <BlockDialog
          instructors={rights.instructorOnly ? staff.filter((member) => member.user_id === me) : staff}
          names={names}
          zone={zone}
          start={slot.start}
          end={slot.end}
          instructorId={slot.instructorId}
          lockInstructor={rights.instructorOnly}
          onClose={() => setSlotMode(null)}
          onSave={async (who, start, end, name) => {
            try {
              await addBlock(supabase, schoolId, who, start, end, name);
              setSlotMode(null);
              reload();
            } catch (error) {
              actions.setErr(friendly(error));
            }
          }}
        />
      ) : null}
      {taught ? (
        <TaughtSkillsDialog
          schoolId={schoolId}
          busy={actions.busyId === taught.id}
          error={actions.err}
          onClose={() => setTaught(null)}
          onCommit={(skillIds) => actions.mark(taught, "taught", skillIds, zone)}
        />
      ) : null}
    </>
  );
}
