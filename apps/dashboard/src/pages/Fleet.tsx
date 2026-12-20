import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { addCar, addLot, friendly, listCars, listLots, profileNames, updateCarCompliance, updateLotCoords } from "../lib/api";
import { useAllMembers } from "../lib/useAllMembers";
import { useSchool } from "../session";
import { daysUntil, dueTone } from "../lib/due";
import { fmtDate } from "../lib/format";
import { schoolTimeZone } from "../lib/time";
import type { Car, Lot } from "../lib/types";
import { t } from "../l10n";
import { DataTable, type DataColumn, type RowAction } from "../components/kit/DataTable";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";

const LotMap = lazy(() => import("../components/LotMap").then((m) => ({ default: m.LotMap })));

type DueKey = "service_due" | "inspect_due" | "reg_due" | "ins_due";

function dueLabel(k: DueKey) {
  if (k === "service_due") return t("fleet.label.serviceDue");
  if (k === "inspect_due") return t("fleet.label.inspectDue");
  if (k === "reg_due") return t("fleet.label.regDue");
  return t("fleet.label.insDue");
}

/** A due date with its distance: amber within 30 days, red once past. */
function DueDate({ date, zone }: { date: string | null | undefined; zone: string }) {
  if (!date) return <>—</>;
  const days = daysUntil(date, zone);
  const tone = dueTone(days);
  const when = fmtDate(date, zone);
  const text =
    days < 0 ? t("fleet.label.dueOver", { date: when, days: -days }) : days === 0 ? t("fleet.label.dueToday", { date: when }) : null;
  if (tone === "ok") return <span className="due ok">{when}</span>;
  return <Badge tone={tone}>{text ?? t("fleet.label.dueIn", { date: when, days })}</Badge>;
}

export default function FleetPage() {
  const membership = useSchool();
  const schoolId = membership.school_id;
  const schoolCity = membership.schools?.city ?? "";
  const zone = schoolTimeZone(membership.schools);
  const [params] = useSearchParams();
  const tab = params.get("tab") === "lots" ? "lots" : "cars";
  const { members, error: membersError } = useAllMembers();
  const instructors = useMemo(() => members.filter((m) => m.role === "instructor" || m.role === "owner" || m.role === "admin"), [members]);
  const [cars, setCars] = useState<Car[] | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [showCar, setShowCar] = useState(false);
  const [showLot, setShowLot] = useState(false);
  const [editCar, setEditCar] = useState<Car | null>(null);
  const [pinId, setPinId] = useState<string | null>(null);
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
  const onPin = useCallback(
    async (lotId: string, lat: number, lng: number) => {
      await updateLotCoords(supabase, lotId, schoolId, lat, lng);
      await load();
    },
    [schoolId, load],
  );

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

  const carColumns = useMemo<DataColumn<Car>[]>(
    () => [
      {
        id: "name",
        header: t("fleet.column.name"),
        sortValue: (c) => c.name,
        cell: (c) => (
          <>
            <span className="car-dot" style={{ background: c.color }} aria-hidden /> {c.name}
            {c.dual_control ? null : ` · ${t("fleet.label.noDual")}`}
          </>
        ),
      },
      { id: "plate", header: t("fleet.column.plate"), sortValue: (c) => c.plate, cell: (c) => c.plate || "—" },
      {
        id: "instructor",
        header: t("fleet.column.instructor"),
        sortValue: (c) => names[c.assigned_user_id ?? ""] ?? "",
        cell: (c) => (c.assigned_user_id ? (names[c.assigned_user_id] ?? "…") : "—"),
      },
      ...(["service_due", "reg_due", "ins_due"] as const).map<DataColumn<Car>>((k) => ({
        id: k,
        header: k === "service_due" ? t("fleet.column.service") : k === "reg_due" ? t("fleet.column.reg") : t("fleet.column.ins"),
        sortValue: (c) => c[k] ?? "9999",
        cell: (c) => <DueDate date={c[k]} zone={zone} />,
      })),
    ],
    [names, zone],
  );

  const carMenu = (c: Car): RowAction[] => [{ id: "edit", label: t("fleet.button.edit"), onSelect: () => setEditCar({ ...c }) }];

  return (
    <>
      <PageHeader title={t("fleet.title.page")} desc={t("fleet.subtitle.text")}>
        {tab === "cars" ? (
          <button className="btn primary with-icon" onClick={() => setShowCar(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("fleet.button.car")}
          </button>
        ) : (
          <button className="btn primary with-icon" onClick={() => setShowLot(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("fleet.button.lot")}
          </button>
        )}
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}

      {tab === "cars" ? (
        <Card title={t("fleet.title.cars")} count={cars?.length ?? 0}>
          {cars === null ? (
            <Loading />
          ) : !cars.length ? (
            <Empty>
              {t("fleet.hint.noCars")} {t("fleet.hint.addCars")}
            </Empty>
          ) : (
            <DataTable
              rows={cars}
              columns={carColumns}
              rowId={(c) => c.id}
              rowName={(c) => c.name}
              caption={t("fleet.table.carsCaption")}
              hideCaption
              rowMenu={carMenu}
              cardRender={(c) => (
                <div className="stack">
                  <strong>
                    <span className="car-dot" style={{ background: c.color }} aria-hidden /> {c.name}
                  </strong>
                  <div className="muted">
                    {c.plate || "—"} · {c.assigned_user_id ? (names[c.assigned_user_id] ?? "…") : t("fleet.label.unassigned")}
                  </div>
                  {(["service_due", "reg_due", "ins_due"] as const).map((k) => (
                    <div key={k}>
                      {dueLabel(k)}: <DueDate date={c[k]} zone={zone} />
                    </div>
                  ))}
                </div>
              )}
            />
          )}
        </Card>
      ) : (
        <Card
          title={t("fleet.title.lots")}
          count={
            mapLots.length === 1
              ? t("fleet.map.pinnedOne")
              : mapLots.length > 1
                ? t("fleet.map.pinnedMany", { count: mapLots.length })
                : undefined
          }
        >
          {cars === null ? (
            <Loading />
          ) : !lots.length ? (
            <Empty>
              {t("fleet.hint.noLots")} {t("fleet.hint.addLots")}
            </Empty>
          ) : (
            <>
              <Suspense fallback={<div className="muted">{t("fleet.label.loadingMap")}</div>}>
                <LotMap lots={lots} schoolCity={schoolCity} targetId={pinId} onPin={onPin} />
              </Suspense>
              <ul className="fleet-lots" aria-label={t("fleet.title.lots")}>
                {lots.map((l) => (
                  <li key={l.id}>
                    <strong>{l.name}</strong>
                    {l.is_default && <span className="pill">{t("fleet.label.defaultLot")}</span>}
                    <span className="muted">
                      {l.lat != null && l.lng != null
                        ? `${Number(l.lat).toFixed(5)}, ${Number(l.lng).toFixed(5)}`
                        : t("fleet.label.notPinned")}
                    </span>
                    <div className="spacer" />
                    <button
                      className="btn sm"
                      aria-pressed={pinId === l.id}
                      aria-label={`${t("fleet.button.pin")}: ${l.name}`}
                      onClick={() => setPinId(l.id)}
                    >
                      {t("fleet.button.pin")}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="muted">{t("fleet.message.mapCredit")}</p>
            </>
          )}
        </Card>
      )}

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
