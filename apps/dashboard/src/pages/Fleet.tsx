import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { addCar, addLot, friendly, listCars, listLots, profileNames, updateCarCompliance, updateLotCoords } from "../lib/api";
import { useAllMembers } from "../lib/useAllMembers";
import { useSchool } from "../session";
const LotMap = lazy(() => import("../components/LotMap").then((m) => ({ default: m.LotMap })));
import type { Car, Lot } from "../lib/types";
import { t } from "../l10n";
import { Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";

function dueTone(d: string | null | undefined): string {
  if (!d) return "";
  const days = (new Date(d).getTime() - Date.now()) / 86400000;
  if (days < 0) return "bad";
  if (days < 30) return "warn";
  return "ok";
}

function dueLabel(k: "service_due" | "inspect_due" | "reg_due" | "ins_due") {
  if (k === "service_due") return t("fleet.label.serviceDue");
  if (k === "inspect_due") return t("fleet.label.inspectDue");
  if (k === "reg_due") return t("fleet.label.regDue");
  return t("fleet.label.insDue");
}

export default function FleetPage() {
  const membership = useSchool();
  const schoolId = membership.school_id;
  const schoolCity = membership.schools?.city ?? "";
  const { members, error: membersError } = useAllMembers();
  const instructors = useMemo(() => members.filter((m) => m.role === "instructor" || m.role === "owner" || m.role === "admin"), [members]);
  const [cars, setCars] = useState<Car[] | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [showCar, setShowCar] = useState(false);
  const [showLot, setShowLot] = useState(false);
  const [editCar, setEditCar] = useState<Car | null>(null);
  const [carName, setCarName] = useState("");
  const [plate, setPlate] = useState("");
  const [lotName, setLotName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [c, l] = await Promise.all([listCars(supabase, schoolId), listLots(supabase, schoolId)]);
      setCars(c);
      setLots(l);
    } catch (e) {
      setErr(friendly(e));
      setCars([]);
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (membersError) setErr(membersError);
  }, [membersError]);

  useEffect(() => {
    const ids = instructors.map((m) => m.user_id);
    if (!ids.length) return;
    let live = true;
    void profileNames(supabase, ids).then((n) => {
      if (live) setNames(n);
    });
    return () => {
      live = false;
    };
  }, [instructors]);

  const mapLots = useMemo(() => lots.filter((l) => l.lat != null && l.lng != null), [lots]);

  async function saveCar() {
    setBusy(true);
    try {
      await addCar(supabase, { schoolId, name: carName.trim(), plate });
      setShowCar(false);
      setCarName("");
      setPlate("");
      await load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveLot() {
    setBusy(true);
    try {
      await addLot(supabase, schoolId, lotName.trim(), lots.length === 0);
      setShowLot(false);
      setLotName("");
      await load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveCompliance() {
    if (!editCar) return;
    setBusy(true);
    try {
      await updateCarCompliance(supabase, editCar.id, schoolId, {
        service_due: editCar.service_due ?? null,
        inspect_due: editCar.inspect_due ?? null,
        reg_due: editCar.reg_due ?? null,
        ins_due: editCar.ins_due ?? null,
        dual_control: editCar.dual_control,
        notes: editCar.notes ?? "",
        assigned_user_id: editCar.assigned_user_id,
        odo_miles: editCar.odo_miles ?? 0,
      });
      setEditCar(null);
      await load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={t("fleet.title.page")} desc={t("fleet.subtitle.text")}>
        <div className="ph-btn-row">
          <button className="btn with-icon" onClick={() => setShowLot(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("fleet.button.lot")}
          </button>
          <button className="btn primary with-icon" onClick={() => setShowCar(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("fleet.button.car")}
          </button>
        </div>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}

      <Card
        title={t("fleet.title.map")}
        count={
          mapLots.length === 1
            ? t("fleet.map.pinnedOne")
            : mapLots.length > 1
              ? t("fleet.map.pinnedMany", { count: mapLots.length })
              : undefined
        }
      >
        {!lots.length ? (
          <Empty>
            {t("fleet.hint.mapEmpty")} {t("fleet.message.mapCredit")}
          </Empty>
        ) : (
          <Suspense fallback={<div className="muted">{t("fleet.label.loadingMap")}</div>}>
            <LotMap
              lots={lots}
              schoolCity={schoolCity}
              onPin={async (lotId, lat, lng) => {
                await updateLotCoords(supabase, lotId, schoolId, lat, lng);
                await load();
              }}
            />
          </Suspense>
        )}
        {lots.length > 0 && (
          <ul className="fleet-lots">
            {lots.map((l) => (
              <li key={l.id}>
                <strong>{l.name}</strong>
                {l.is_default && <span className="pill">{t("fleet.label.defaultLot")}</span>}
                <span className="muted">
                  {l.lat != null && l.lng != null ? `${Number(l.lat).toFixed(5)}, ${Number(l.lng).toFixed(5)}` : t("fleet.label.notPinned")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("fleet.title.cars")} count={cars?.length ?? 0}>
        {cars === null ? (
          <Loading />
        ) : !cars.length ? (
          <Empty>
            {t("fleet.hint.noCars")} {t("fleet.hint.addCars")}
          </Empty>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t("fleet.column.name")}</th>
                  <th>{t("fleet.column.plate")}</th>
                  <th>{t("fleet.column.instructor")}</th>
                  <th>{t("fleet.column.service")}</th>
                  <th>{t("fleet.column.reg")}</th>
                  <th>{t("fleet.column.ins")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {cars.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="car-dot" style={{ background: c.color }} /> {c.name}
                      {c.dual_control ? null : (
                        <>
                          {" · "}
                          {t("fleet.label.noDual")}
                        </>
                      )}
                    </td>
                    <td>{c.plate || "—"}</td>
                    <td>{c.assigned_user_id ? (names[c.assigned_user_id] ?? "…") : "—"}</td>
                    <td className={dueTone(c.service_due)}>{c.service_due ?? "—"}</td>
                    <td className={dueTone(c.reg_due)}>{c.reg_due ?? "—"}</td>
                    <td className={dueTone(c.ins_due)}>{c.ins_due ?? "—"}</td>
                    <td>
                      <button className="btn sm" onClick={() => setEditCar({ ...c })}>
                        {t("fleet.button.edit")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {showCar && (
        <Modal title={t("fleet.title.addCar")} onClose={() => setShowCar(false)}>
          <label>
            {t("fleet.label.name")}
            <input value={carName} onChange={(e) => setCarName(e.target.value)} required />
          </label>
          <label>
            {t("fleet.label.plate")}
            <input value={plate} onChange={(e) => setPlate(e.target.value)} />
          </label>
          <div className="row end">
            <button className="btn" onClick={() => setShowCar(false)}>
              {t("fleet.button.cancel")}
            </button>
            <button className="btn primary" disabled={busy || !carName.trim()} onClick={() => void saveCar()}>
              {t("fleet.button.add")}
            </button>
          </div>
        </Modal>
      )}
      {showLot && (
        <Modal title={t("fleet.title.addLot")} onClose={() => setShowLot(false)}>
          <label>
            {t("fleet.label.name")}
            <input value={lotName} onChange={(e) => setLotName(e.target.value)} required />
          </label>
          <div className="row end">
            <button className="btn" onClick={() => setShowLot(false)}>
              {t("fleet.button.cancel")}
            </button>
            <button className="btn primary" disabled={busy || !lotName.trim()} onClick={() => void saveLot()}>
              {t("fleet.button.add")}
            </button>
          </div>
        </Modal>
      )}
      {editCar && (
        <Modal title={t("fleet.title.editCar", { name: editCar.name })} onClose={() => setEditCar(null)}>
          <label>
            {t("fleet.label.assigned")}
            <select
              value={editCar.assigned_user_id ?? ""}
              onChange={(e) => setEditCar({ ...editCar, assigned_user_id: e.target.value || null })}
            >
              <option value="">{t("fleet.label.unassigned")}</option>
              {instructors.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {names[m.user_id] ?? m.user_id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={editCar.dual_control}
              onChange={(e) => setEditCar({ ...editCar, dual_control: e.target.checked })}
            />{" "}
            {t("fleet.label.dualControl")}
          </label>
          {(["service_due", "inspect_due", "reg_due", "ins_due"] as const).map((k) => (
            <label key={k}>
              {dueLabel(k)}
              <input type="date" value={editCar[k] ?? ""} onChange={(e) => setEditCar({ ...editCar, [k]: e.target.value || null })} />
            </label>
          ))}
          <label>
            {t("fleet.label.notes")}
            <input value={editCar.notes ?? ""} onChange={(e) => setEditCar({ ...editCar, notes: e.target.value })} />
          </label>
          <div className="row end">
            <button className="btn" onClick={() => setEditCar(null)}>
              {t("fleet.button.cancel")}
            </button>
            <button className="btn primary" disabled={busy} onClick={() => void saveCompliance()}>
              {t("fleet.button.save")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
