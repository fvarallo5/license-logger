import { useState } from "react";
import { Modal } from "../../components/ui";
import { t } from "../../l10n";
import { lessonKindLabel, meetLabel } from "../../lib/labels";
import { formatDateTime } from "../../lib/time";
import { fromLocalInput, toLocalInput } from "../../lib/scheduleView";
import type { Car, Member, SlotTemplate, StudentProgressRow } from "../../lib/types";

const DAY_NUMBERS = [1, 2, 3, 4, 5, 6, 0] as const;

function dayLabel(day: number): string {
  if (day === 1) return t("plan.day.button.mon");
  if (day === 2) return t("plan.day.button.tue");
  if (day === 3) return t("plan.day.button.wed");
  if (day === 4) return t("plan.day.button.thu");
  if (day === 5) return t("plan.day.button.fri");
  if (day === 6) return t("plan.day.button.sat");
  return t("plan.day.button.sun");
}

function personOptions(people: Member[], names: Record<string, string>) {
  return people.map((member) => (
    <option key={member.user_id} value={member.user_id}>
      {names[member.user_id] || member.user_id.slice(0, 8)}
    </option>
  ));
}

export function SlotChoiceDialog({
  start,
  zone,
  onBook,
  onBlock,
  onClose,
}: {
  start: string;
  zone: string;
  onBook: () => void;
  onBlock: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={t("schedule.slot.title")} onClose={onClose}>
      <p className="muted">{formatDateTime(start, zone)}</p>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn primary" onClick={onBook}>
          {t("plan.book.button.open")}
        </button>
        <button type="button" className="btn" onClick={onBlock}>
          {t("plan.block.button.open")}
        </button>
      </div>
    </Modal>
  );
}

export function BookDialog({
  students,
  instructors,
  cars,
  names,
  zone,
  start,
  end,
  instructorId,
  lockInstructor,
  onClose,
  onSave,
}: {
  students: StudentProgressRow[];
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  zone: string;
  start: string;
  end: string;
  instructorId: string;
  lockInstructor: boolean;
  onClose: () => void;
  onSave: (fields: {
    studentId: string;
    instructorId: string;
    start: string;
    end: string;
    meet: string;
    carId: string | null;
  }) => Promise<void>;
}) {
  const [studentId, setStudentId] = useState(students[0]?.student_id ?? "");
  const [who, setWho] = useState(instructorId);
  const [startLocal, setStartLocal] = useState(toLocalInput(start, zone));
  const [endLocal, setEndLocal] = useState(toLocalInput(end, zone));
  const [meet, setMeet] = useState("lot");
  const [carId, setCarId] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t("plan.book.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.book.label.student")}
        <select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
          {students.map((student) => (
            <option key={student.student_id} value={student.student_id}>
              {student.first_name} {student.last_name}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.instructor")}
        <select value={who} disabled={lockInstructor} onChange={(event) => setWho(event.target.value)}>
          {personOptions(instructors, names)}
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.start")}
        <input type="datetime-local" value={startLocal} onChange={(event) => setStartLocal(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.book.label.end")}
        <input type="datetime-local" value={endLocal} onChange={(event) => setEndLocal(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.book.label.meet")}
        <select value={meet} onChange={(event) => setMeet(event.target.value)}>
          <option value="lot">{t("plan.template.label.lot")}</option>
          <option value="pickup">{t("plan.template.label.pickup")}</option>
        </select>
      </label>
      <label className="stack">
        {t("plan.book.label.car")}
        <select value={carId} onChange={(event) => setCarId(event.target.value)}>
          <option value="">{t("plan.book.label.noCar")}</option>
          {cars.map((car) => (
            <option key={car.id} value={car.id}>
              {car.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t("plan.book.button.back")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !studentId || !startLocal || !endLocal}
          onClick={() => {
            const startIso = fromLocalInput(startLocal, zone);
            const endIso = fromLocalInput(endLocal, zone);
            if (!startIso || !endIso) return;
            setBusy(true);
            void onSave({ studentId, instructorId: who, start: startIso, end: endIso, meet, carId: carId || null }).finally(() =>
              setBusy(false),
            );
          }}
        >
          {t("plan.book.button.save")}
        </button>
      </div>
    </Modal>
  );
}

export function BlockDialog({
  instructors,
  names,
  zone,
  start,
  end,
  instructorId,
  lockInstructor,
  onClose,
  onSave,
}: {
  instructors: Member[];
  names: Record<string, string>;
  zone: string;
  start: string;
  end: string;
  instructorId: string;
  lockInstructor: boolean;
  onClose: () => void;
  onSave: (instructorId: string, start: string, end: string, name: string) => Promise<void>;
}) {
  const [who, setWho] = useState(instructorId);
  const [startLocal, setStartLocal] = useState(toLocalInput(start, zone));
  const [endLocal, setEndLocal] = useState(toLocalInput(end, zone));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t("plan.block.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.block.label.instructor")}
        <select value={who} disabled={lockInstructor} onChange={(event) => setWho(event.target.value)}>
          {personOptions(instructors, names)}
        </select>
      </label>
      <label className="stack">
        {t("schedule.block.label.reason")}
        <input value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.block.label.start")}
        <input type="datetime-local" value={startLocal} onChange={(event) => setStartLocal(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.block.label.end")}
        <input type="datetime-local" value={endLocal} onChange={(event) => setEndLocal(event.target.value)} />
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t("plan.block.button.back")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !startLocal || !endLocal}
          onClick={() => {
            const startIso = fromLocalInput(startLocal, zone);
            const endIso = fromLocalInput(endLocal, zone);
            if (!startIso || !endIso) return;
            setBusy(true);
            void onSave(who, startIso, endIso, reason.trim() || lessonKindLabel("blocked")).finally(() => setBusy(false));
          }}
        >
          {t("plan.block.button.save")}
        </button>
      </div>
    </Modal>
  );
}

export type TemplateFields = {
  instructorId: string;
  name: string;
  durationMinutes: number;
  days: number[];
  windowStart: string;
  windowEnd: string;
  meet: string;
  carId: string | null;
};

export function TemplateDialog({
  instructors,
  cars,
  names,
  initial,
  lockInstructor,
  onClose,
  onSave,
}: {
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  initial: SlotTemplate | null;
  lockInstructor: boolean;
  onClose: () => void;
  onSave: (fields: TemplateFields) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? t("plan.template.hint.defaultName"));
  const [instructorId, setInstructorId] = useState(initial?.instructor_id ?? instructors[0]?.user_id ?? "");
  const [duration, setDuration] = useState(initial?.duration_minutes ?? 60);
  const [days, setDays] = useState<number[]>(initial?.days?.length ? [...initial.days] : [1, 2, 3, 4, 5]);
  const [windowStart, setWindowStart] = useState((initial?.window_start ?? "09:00").slice(0, 5));
  const [windowEnd, setWindowEnd] = useState((initial?.window_end ?? "17:00").slice(0, 5));
  const [meet, setMeet] = useState(initial?.meet ?? "lot");
  const [carId, setCarId] = useState(initial?.car_id ?? "");
  const [busy, setBusy] = useState(false);
  const toggleDay = (day: number) => setDays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day].sort()));
  return (
    <Modal title={initial ? t("schedule.availability.title.edit") : t("plan.template.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("plan.template.label.name")}
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.template.label.instructor")}
        <select value={instructorId} disabled={lockInstructor} onChange={(event) => setInstructorId(event.target.value)}>
          {personOptions(instructors, names)}
        </select>
      </label>
      <label className="stack">
        {t("plan.template.label.duration")}
        <input type="number" min={15} value={duration} onChange={(event) => setDuration(Number(event.target.value))} />
      </label>
      <fieldset className="stack">
        <legend>{t("plan.template.label.days")}</legend>
        <div className="board-actions">
          {DAY_NUMBERS.map((day) => (
            <button key={day} type="button" className={`btn sm${days.includes(day) ? " primary" : ""}`} onClick={() => toggleDay(day)}>
              {dayLabel(day)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="stack">
        {t("plan.template.label.windowStart")}
        <input value={windowStart} onChange={(event) => setWindowStart(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.template.label.windowEnd")}
        <input value={windowEnd} onChange={(event) => setWindowEnd(event.target.value)} />
      </label>
      <label className="stack">
        {t("plan.template.label.meet")}
        <select value={meet} onChange={(event) => setMeet(event.target.value)}>
          <option value="lot">{meetLabel("lot")}</option>
          <option value="pickup">{meetLabel("pickup")}</option>
        </select>
      </label>
      <label className="stack">
        {t("plan.template.label.car")}
        <select value={carId} onChange={(event) => setCarId(event.target.value)}>
          <option value="">{t("plan.template.label.anyCar")}</option>
          {cars.map((car) => (
            <option key={car.id} value={car.id}>
              {car.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t("plan.template.button.back")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !name.trim() || !instructorId}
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

export function ReassignDialog({
  instructors,
  cars,
  names,
  instructorId,
  carId,
  onClose,
  onSave,
}: {
  instructors: Member[];
  cars: Car[];
  names: Record<string, string>;
  instructorId: string;
  carId: string | null;
  onClose: () => void;
  onSave: (instructorId: string, carId: string | null) => void;
}) {
  const [who, setWho] = useState(instructorId);
  const [car, setCar] = useState(carId ?? "");
  return (
    <Modal title={t("board.reassign.title.modal")} onClose={onClose}>
      <label className="stack">
        {t("board.reassign.label.instructor")}
        <select aria-label={t("board.reassign.label.newInstructor")} value={who} onChange={(event) => setWho(event.target.value)}>
          {personOptions(instructors, names)}
        </select>
      </label>
      <label className="stack">
        {t("board.reassign.label.car")}
        <select aria-label={t("board.reassign.label.car")} value={car} onChange={(event) => setCar(event.target.value)}>
          <option value="">{t("board.reassign.label.noCar")}</option>
          {cars.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t("board.reassign.button.back")}
        </button>
        <button type="button" className="btn primary" onClick={() => onSave(who, car || null)}>
          {t("board.reassign.button.save")}
        </button>
      </div>
    </Modal>
  );
}

export function DeclineDialog({ onClose, onSave }: { onClose: () => void; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t("schedule.decline.title")} onClose={onClose}>
      <label className="stack">
        {t("schedule.decline.label.reason")}
        <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
      </label>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="button" className="btn" onClick={onClose}>
          {t("plan.book.button.back")}
        </button>
        <button
          type="button"
          className="btn danger"
          disabled={busy || !reason.trim()}
          onClick={() => {
            setBusy(true);
            void onSave(reason.trim()).finally(() => setBusy(false));
          }}
        >
          {t("schedule.decline.button.save")}
        </button>
      </div>
    </Modal>
  );
}
