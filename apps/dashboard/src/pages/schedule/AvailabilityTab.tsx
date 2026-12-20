import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Empty, ErrorBox, Loading } from "../../components/ui";
import { t } from "../../l10n";
import { addSlotTemplate, friendly, listCars, listLots, listSlotTemplates, profileNames, setSlotTemplateActive } from "../../lib/api";
import { lessonKindLabel, meetLabel } from "../../lib/labels";
import { perms } from "../../lib/perms";
import { formatTime, schoolTimeZone, wallTimeToUtc, zonedParts } from "../../lib/time";
import { supabase } from "../../lib/supabase";
import { useAllMembers } from "../../lib/useAllMembers";
import { useSchool, useSession } from "../../session";
import type { Car, Lot, Member, SlotTemplate } from "../../lib/types";
import { TemplateDialog, type TemplateFields } from "./dialogs";

function dayLabel(day: number): string {
  if (day === 1) return t("plan.day.button.mon");
  if (day === 2) return t("plan.day.button.tue");
  if (day === 3) return t("plan.day.button.wed");
  if (day === 4) return t("plan.day.button.thu");
  if (day === 5) return t("plan.day.button.fri");
  if (day === 6) return t("plan.day.button.sat");
  return t("plan.day.button.sun");
}

function clockLabel(value: string, zone: string): string {
  const [hour, minute] = value.split(":").map((part) => Number(part));
  const today = zonedParts(new Date(), zone);
  return formatTime(wallTimeToUtc(today.year, today.month, today.day, hour || 0, minute || 0, 0, zone), zone);
}

export function AvailabilityTab() {
  const { session } = useSession();
  const current = useSchool();
  const rights = perms(current);
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const me = session?.user.id ?? "";
  const { members } = useAllMembers();
  const [templates, setTemplates] = useState<SlotTemplate[] | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<SlotTemplate | null | undefined>(undefined);

  const staff = useMemo(
    () => members.filter((member) => member.role === "instructor" || member.role === "owner" || member.role === "admin"),
    [members],
  );
  const instructors = rights.instructorOnly ? staff.filter((member) => member.user_id === me) : staff;

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [rows, carRows, lotRows] = await Promise.all([
        listSlotTemplates(supabase, schoolId),
        listCars(supabase, schoolId).catch(() => [] as Car[]),
        listLots(supabase, schoolId).catch(() => [] as Lot[]),
      ]);
      const visible = rights.instructorOnly ? rows.filter((row) => row.instructor_id === me) : rows;
      setTemplates(visible);
      setCars(carRows);
      setLots(lotRows);
      const ids = [...new Set([...visible.map((row) => row.instructor_id), ...staff.map((member) => member.user_id)])];
      setNames(await profileNames(supabase, ids));
    } catch (error) {
      setErr(friendly(error));
      setTemplates([]);
    }
  }, [schoolId, rights.instructorOnly, me, staff]);

  useEffect(() => {
    void load();
  }, [load, tick]);

  async function save(fields: TemplateFields) {
    await addSlotTemplate(supabase, {
      schoolId,
      instructorId: fields.instructorId,
      name: fields.name,
      durationMinutes: fields.durationMinutes,
      days: fields.days,
      windowStart: fields.windowStart,
      windowEnd: fields.windowEnd,
      meet: fields.meet,
      carId: fields.carId,
    });
    if (editing?.id) {
      try {
        await setSlotTemplateActive(supabase, editing.id, false);
      } catch (error) {
        setErr(friendly(error));
      }
    }
    setEditing(undefined);
    setTick((value) => value + 1);
  }

  async function setActive(row: SlotTemplate, active: boolean) {
    setErr(null);
    try {
      await setSlotTemplateActive(supabase, row.id, active);
      setTick((value) => value + 1);
    } catch (error) {
      setErr(friendly(error));
    }
  }

  const ordered = [...(templates ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <button type="button" className="btn primary" onClick={() => setEditing(null)}>
          {t("plan.template.button.add")}
        </button>
      </div>
      {err ? <ErrorBox error={err} onRetry={() => setTick((value) => value + 1)} /> : null}
      {templates === null && !err ? <Loading label={t("plan.template.hint.loading")} /> : null}
      {templates && ordered.length === 0 ? <Empty>{t("plan.template.hint.empty")}</Empty> : null}
      {ordered.length > 0 ? (
        <div className="sched-card-grid">
          {ordered.map((row) => {
            const car = cars.find((item) => item.id === row.car_id);
            const lot = lots.find((item) => item.id === row.lot_id);
            return (
              <article key={row.id} className="card sched-card">
                <h3>{row.name}</h3>
                <p>{names[row.instructor_id] || t("plan.template.label.instructor")}</p>
                <p>{(row.days || []).map((day) => dayLabel(day)).join(" ")}</p>
                <p>
                  {clockLabel(row.window_start, zone)} – {clockLabel(row.window_end, zone)}
                </p>
                <p>{t("plan.template.hint.minutes", { count: row.duration_minutes })}</p>
                <p>{car?.name || t("plan.template.label.anyCar")}</p>
                <p>{lot ? lot.name : meetLabel(row.meet)}</p>
                <p>{lessonKindLabel(row.kind)}</p>
                <Badge tone={row.active ? "ok" : "warn"}>
                  {row.active ? t("plan.template.label.active") : t("schedule.availability.hint.paused")}
                </Badge>
                <div className="sched-panel-actions">
                  <button type="button" className="btn sm" onClick={() => setEditing(row)}>
                    {t("schedule.availability.button.edit")}
                  </button>
                  {row.active ? (
                    <button type="button" className="btn sm" onClick={() => void setActive(row, false)}>
                      {t("schedule.availability.button.pause")}
                    </button>
                  ) : (
                    <button type="button" className="btn sm" onClick={() => void setActive(row, true)}>
                      {t("schedule.availability.button.resume")}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
      {editing !== undefined ? (
        <TemplateDialog
          instructors={instructors.length ? instructors : ([{ user_id: me, role: "instructor" }] as Member[])}
          cars={cars}
          names={names}
          initial={editing}
          lockInstructor={rights.instructorOnly}
          onClose={() => setEditing(undefined)}
          onSave={save}
        />
      ) : null}
    </>
  );
}
