import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import {
  acceptReservation,
  addBlock,
  addSlotTemplate,
  bookLesson,
  declineReservation,
  friendly,
  listCars,
  listReservations,
  listSlotTemplates,
  profileNames,
  studentsPage,
} from "../lib/api";
import { perms } from "../lib/perms";
import { statusTone } from "../lib/format";
import { lessonKindLabel, meetLabel, requestStatusLabel } from "../lib/labels";
import { addDays, fmtTime, weekStart } from "../lib/boardHelpers";
import { formatDate, schoolTimeZone } from "../lib/time";
import { useAllMembers } from "../lib/useAllMembers";
import { useSchool, useSession } from "../session";
import type { Car, Member, Reservation, SlotTemplate, StudentProgressRow } from "../lib/types";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";
import { t } from "../l10n";

function dayName(d: number): string {
  const index = (d + 6) % 7;
  if (index === 0) return t("plan.day.button.mon");
  if (index === 1) return t("plan.day.button.tue");
  if (index === 2) return t("plan.day.button.wed");
  if (index === 3) return t("plan.day.button.thu");
  if (index === 4) return t("plan.day.button.fri");
  if (index === 5) return t("plan.day.button.sat");
  return t("plan.day.button.sun");
}

export default function PlanPage() {
  const { session } = useSession();
  const current = useSchool();
  const p = perms(current);
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const me = session?.user.id ?? "";
  const { members } = useAllMembers();
  const instructors = useMemo(() => members.filter((m) => m.role === "instructor" || m.role === "owner" || m.role === "admin"), [members]);

  const [anchor, setAnchor] = useState(() => weekStart(new Date()));
  const [templates, setTemplates] = useState<SlotTemplate[] | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [cars, setCars] = useState<Car[]>([]);
  const [students, setStudents] = useState<StudentProgressRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [showTemplate, setShowTemplate] = useState(false);
  const [showBook, setShowBook] = useState(false);
  const [showBlock, setShowBlock] = useState(false);

  const from = anchor;
  const to = useMemo(() => addDays(anchor, 7), [anchor]);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [tpl, res, carRows, stu] = await Promise.all([
        listSlotTemplates(supabase, schoolId),
        listReservations(supabase, schoolId, from, to),
        listCars(supabase, schoolId).catch(() => [] as Car[]),
        studentsPage(supabase, schoolId, null, 100),
      ]);
      setTemplates(p.instructorOnly ? tpl.filter((slot) => slot.instructor_id === me) : tpl);
      setReservations(p.instructorOnly ? res.filter((r) => r.instructor_id === me) : res.filter((r) => r.status === "requested"));
      setCars(carRows);
      setStudents(stu.rows);
      const ids = [
        ...new Set([...tpl.map((slot) => slot.instructor_id), ...res.map((r) => r.instructor_id), ...instructors.map((m) => m.user_id)]),
      ];
      const prof = await profileNames(supabase, ids);
      setNames((prev) => ({ ...prev, ...prof }));
    } catch (e) {
      setErr(friendly(e));
      setTemplates([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tick forces reload after mutations
  }, [schoolId, from, to, p.instructorOnly, me, tick, instructors]);

  useEffect(() => {
    void load();
  }, [load]);

  const openRequests = reservations.filter((r) => r.status === "requested");

  return (
    <>
      <PageHeader title={t("plan.page.title.main")} desc={t("plan.page.hint.desc")}>
        <button className="btn" aria-label={t("plan.range.label.previous")} onClick={() => setAnchor((a) => addDays(a, -7))}>
          ←
        </button>
        <span className="pill light">
          {formatDate(anchor, zone, { month: "short", day: "numeric" })} –{" "}
          {formatDate(addDays(anchor, 6), zone, { month: "short", day: "numeric" })}
        </span>
        <button className="btn" aria-label={t("plan.range.label.next")} onClick={() => setAnchor((a) => addDays(a, 7))}>
          →
        </button>
        <button className="btn" onClick={() => setAnchor(weekStart(new Date()))}>
          {t("plan.range.button.week")}
        </button>
        {p.manageBoard && (
          <button className="btn primary with-icon" onClick={() => setShowTemplate(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("plan.template.button.add")}
          </button>
        )}
        <button className="btn" onClick={() => setShowBook(true)}>
          {t("plan.book.button.open")}
        </button>
        <button className="btn" onClick={() => setShowBlock(true)}>
          {t("plan.block.button.open")}
        </button>
      </PageHeader>

      {err && <ErrorBox error={err} onRetry={() => setTick((n) => n + 1)} />}

      <Card title={t("plan.requests.title.card")} count={openRequests.length}>
        {openRequests.length === 0 ? (
          <Empty>{t("plan.requests.hint.empty")}</Empty>
        ) : (
          <ul className="plan-list">
            {openRequests.map((r) => (
              <li key={r.id} className="plan-row">
                <div>
                  <strong>
                    {fmtTime(r.start_at, zone)}–{fmtTime(r.end_at, zone)}
                  </strong>
                  <span className="muted">
                    {" · "}
                    {names[r.instructor_id] || t("plan.requests.label.instructor")}
                    {" · "}
                    {meetLabel(r.meet)}
                    {" · "}
                    {lessonKindLabel(r.kind)}
                  </span>
                  {r.note && <div className="muted">{r.note}</div>}
                </div>
                <Badge tone={statusTone(r.status)}>{requestStatusLabel(r.status)}</Badge>
                {p.manageBoard || r.instructor_id === me ? (
                  <div className="board-actions">
                    <button
                      className="btn sm primary"
                      onClick={() =>
                        void acceptReservation(supabase, r.id)
                          .then(() => setTick((n) => n + 1))
                          .catch((e) => setErr(friendly(e)))
                      }
                    >
                      {t("plan.requests.button.accept")}
                    </button>
                    <button
                      className="btn sm"
                      onClick={() => {
                        const reason = window.prompt(t("plan.requests.hint.decline")) || "";
                        if (!reason.trim()) return;
                        void declineReservation(supabase, r.id, reason)
                          .then(() => setTick((n) => n + 1))
                          .catch((e) => setErr(friendly(e)));
                      }}
                    >
                      {t("plan.requests.button.decline")}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("plan.template.title.card")} count={templates === null ? "" : templates.length}>
        {templates === null ? (
          <Loading label={t("plan.template.hint.loading")} />
        ) : templates.length === 0 ? (
          <Empty>{t("plan.template.hint.empty")}</Empty>
        ) : (
          <div className="plan-templates">
            {templates.map((slot) => (
              <article key={slot.id} className="board-card">
                <div className="board-card-top">
                  <div>
                    <h3>{slot.name}</h3>
                    <p className="muted">
                      {names[slot.instructor_id] || t("plan.template.label.instructor")}
                      {" · "}
                      {t("plan.template.hint.minutes", { count: slot.duration_minutes })}
                    </p>
                    <p className="muted">
                      {slot.window_start.slice(0, 5)}–{slot.window_end.slice(0, 5)} · {(slot.days || []).map((d) => dayName(d)).join(" ")}
                    </p>
                  </div>
                  <Badge tone="info">{t("plan.template.label.active")}</Badge>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      {showTemplate && (
        <TemplateModal
          instructors={instructors}
          cars={cars}
          names={names}
          defaultInstructor={p.instructorOnly ? me : instructors[0]?.user_id || me}
          onClose={() => setShowTemplate(false)}
          onSave={async (form) => {
            try {
              await addSlotTemplate(supabase, { schoolId, ...form });
              setShowTemplate(false);
              setTick((n) => n + 1);
            } catch (e) {
              setErr(friendly(e));
            }
          }}
        />
      )}

      {showBook && (
        <BookModal
          students={students}
          instructors={instructors}
          cars={cars}
          names={names}
          defaultInstructor={p.instructorOnly ? me : instructors[0]?.user_id || me}
          onClose={() => setShowBook(false)}
          onSave={async (form) => {
            try {
              await bookLesson(supabase, { schoolId, ...form });
              setShowBook(false);
              setTick((n) => n + 1);
            } catch (e) {
              setErr(friendly(e));
            }
          }}
        />
      )}

      {showBlock && (
        <BlockModal
          instructors={instructors}
          names={names}
          defaultInstructor={p.instructorOnly ? me : instructors[0]?.user_id || me}
          onClose={() => setShowBlock(false)}
          onSave={async (instructorId, start, end, name) => {
            try {
              await addBlock(supabase, schoolId, instructorId, start, end, name);
              setShowBlock(false);
              setTick((n) => n + 1);
            } catch (e) {
              setErr(friendly(e));
            }
          }}
        />
      )}
    </>
  );
}

function TemplateModal({
  instructors,
  cars,
  names,
  defaultInstructor,
  onClose,
  onSave,
}: {
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  defaultInstructor: string;
  onClose: () => void;
  onSave: (f: {
    instructorId: string;
    name: string;
    durationMinutes: number;
    days: number[];
    windowStart: string;
    windowEnd: string;
    meet: string;
    carId: string | null;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(t("plan.template.hint.defaultName"));
  const [instructorId, setInstructorId] = useState(defaultInstructor);
  const [duration, setDuration] = useState(60);
  const [days, setDays] = useState([1, 2, 3, 4, 5]);
  const [windowStart, setWindowStart] = useState("09:00");
  const [windowEnd, setWindowEnd] = useState("17:00");
  const [meet, setMeet] = useState("lot");
  const [carId, setCarId] = useState("");
  const [busy, setBusy] = useState(false);
  const toggleDay = (d: number) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  return (
    <Modal title={t("plan.template.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.template.label.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="stack">
        {t("plan.template.label.instructor")}
        <select value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
          {instructors.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {names[m.user_id] || m.user_id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("plan.template.label.duration")}
        <input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
      </label>
      <fieldset className="stack">
        <legend>{t("plan.template.label.days")}</legend>
        <div className="board-actions">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} type="button" className={`btn sm${days.includes(d) ? " primary" : ""}`} onClick={() => toggleDay(d)}>
              {dayName(d)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="stack">
        {t("plan.template.label.windowStart")}
        <input value={windowStart} onChange={(e) => setWindowStart(e.target.value)} placeholder="09:00" />
      </label>
      <label className="stack">
        {t("plan.template.label.windowEnd")}
        <input value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} placeholder="17:00" />
      </label>
      <label className="stack">
        {t("plan.template.label.meet")}
        <select value={meet} onChange={(e) => setMeet(e.target.value)}>
          <option value="lot">{t("plan.template.label.lot")}</option>
          <option value="pickup">{t("plan.template.label.pickup")}</option>
        </select>
      </label>
      <label className="stack">
        {t("plan.template.label.car")}
        <select value={carId} onChange={(e) => setCarId(e.target.value)}>
          <option value="">{t("plan.template.label.anyCar")}</option>
          {cars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn" onClick={onClose}>
          {t("plan.template.button.back")}
        </button>
        <button
          className="btn primary"
          disabled={busy || !name.trim()}
          onClick={() => {
            setBusy(true);
            void onSave({
              instructorId,
              name: name.trim(),
              durationMinutes: duration,
              days,
              windowStart,
              windowEnd,
              meet,
              carId: carId || null,
            }).finally(() => setBusy(false));
          }}
        >
          {t("plan.template.button.save")}
        </button>
      </div>
    </Modal>
  );
}

function BookModal({
  students,
  instructors,
  cars,
  names,
  defaultInstructor,
  onClose,
  onSave,
}: {
  students: StudentProgressRow[];
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  defaultInstructor: string;
  onClose: () => void;
  onSave: (f: { studentId: string; instructorId: string; start: string; end: string; meet: string; carId: string | null }) => Promise<void>;
}) {
  const [studentId, setStudentId] = useState(students[0]?.student_id || "");
  const [instructorId, setInstructorId] = useState(defaultInstructor);
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [meet, setMeet] = useState("lot");
  const [carId, setCarId] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t("plan.book.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.book.label.student")}
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
          {students.map((s) => (
            <option key={s.student_id} value={s.student_id}>
              {s.first_name} {s.last_name}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.instructor")}
        <select value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
          {instructors.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {names[m.user_id] || m.user_id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.start")}
        <input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} />
      </label>
      <label className="stack">
        {t("plan.book.label.end")}
        <input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
      </label>
      <label className="stack">
        {t("plan.book.label.meet")}
        <select value={meet} onChange={(e) => setMeet(e.target.value)}>
          <option value="lot">{t("plan.template.label.lot")}</option>
          <option value="pickup">{t("plan.template.label.pickup")}</option>
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.car")}
        <select value={carId} onChange={(e) => setCarId(e.target.value)}>
          <option value="">{t("plan.book.label.noCar")}</option>
          {cars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn" onClick={onClose}>
          {t("plan.book.button.back")}
        </button>
        <button
          className="btn primary"
          disabled={busy || !studentId || !startLocal || !endLocal}
          onClick={() => {
            setBusy(true);
            void onSave({
              studentId,
              instructorId,
              start: new Date(startLocal).toISOString(),
              end: new Date(endLocal).toISOString(),
              meet,
              carId: carId || null,
            }).finally(() => setBusy(false));
          }}
        >
          {t("plan.book.button.save")}
        </button>
      </div>
    </Modal>
  );
}

function BlockModal({
  instructors,
  names,
  defaultInstructor,
  onClose,
  onSave,
}: {
  instructors: Member[];
  names: Record<string, string>;
  defaultInstructor: string;
  onClose: () => void;
  onSave: (instructorId: string, start: string, end: string, name: string) => Promise<void>;
}) {
  const [instructorId, setInstructorId] = useState(defaultInstructor);
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [name, setName] = useState(t("plan.block.hint.defaultName"));
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t("plan.block.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.block.label.instructor")}
        <select value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
          {instructors.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {names[m.user_id] || m.user_id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("plan.block.label.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="stack">
        {t("plan.block.label.start")}
        <input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} />
      </label>
      <label className="stack">
        {t("plan.block.label.end")}
        <input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn" onClick={onClose}>
          {t("plan.block.button.back")}
        </button>
        <button
          className="btn primary"
          disabled={busy || !startLocal || !endLocal}
          onClick={() => {
            setBusy(true);
            void onSave(instructorId, new Date(startLocal).toISOString(), new Date(endLocal).toISOString(), name).finally(() =>
              setBusy(false),
            );
          }}
        >
          {t("plan.block.button.save")}
        </button>
      </div>
    </Modal>
  );
}
