import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { deactivatePackage, friendly, listPackageCatalog, upsertPackageCatalog } from "../lib/api";
import { useSchool } from "../session";
import { lessonKindLabel } from "../lib/labels";
import { centsToDollarInput, formatCents, parseDollarsToCents } from "../lib/money";
import type { PackageCatalog } from "../lib/types";
import { t } from "../l10n";
import { Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";
import { InfoTip } from "../components/kit/InfoTip";

export default function PackagesPage() {
  const schoolId = useSchool().school_id;
  const [rows, setRows] = useState<PackageCatalog[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [edit, setEdit] = useState<PackageCatalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [hours, setHours] = useState("6");
  const [price, setPrice] = useState("499.00");
  const [kind, setKind] = useState("btw");

  const load = useCallback(async () => {
    setErr(null);
    try {
      setRows(await listPackageCatalog(supabase, schoolId));
    } catch (e) {
      setErr(friendly(e));
      setRows([]);
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEdit(null);
    setName("");
    setHours("6");
    setPrice("499.00");
    setKind("btw");
    setFormErr(null);
    setShow(true);
  }
  function openEdit(r: PackageCatalog) {
    setEdit(r);
    setName(r.name);
    setHours(String(r.hours));
    setPrice(centsToDollarInput(r.price_cents ?? 0));
    setKind(r.kind);
    setFormErr(null);
    setShow(true);
  }

  async function save() {
    setBusy(true);
    setFormErr(null);
    try {
      await upsertPackageCatalog(supabase, {
        id: edit?.id,
        schoolId,
        name: name.trim(),
        hours: Number(hours),
        priceCents: parseDollarsToCents(price),
        kind,
      });
      setShow(false);
      await load();
    } catch (e) {
      setFormErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(r: PackageCatalog) {
    if (!confirm(t("packages.hint.confirmDeactivate", { name: r.name }))) return;
    try {
      await deactivatePackage(supabase, schoolId, r.id);
      await load();
    } catch (e) {
      setErr(friendly(e));
    }
  }

  return (
    <>
      <PageHeader title={t("shell.title.packages")} info={<InfoTip>{t("packages.hint.info")}</InfoTip>}>
        <button className="btn primary with-icon" onClick={openNew}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          {t("packages.button.add")}
        </button>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}
      {rows === null ? (
        <Loading />
      ) : !rows.length ? (
        <Empty>
          {t("packages.hint.empty")} {t("packages.hint.emptyNext")}
        </Empty>
      ) : (
        <ul className="pkg-grid" aria-label={t("packages.card.list")}>
          {rows.map((r) => (
            <li key={r.id} className="pkg-card">
              <h2>{r.name}</h2>
              <div className="muted">
                {lessonKindLabel(r.kind)} · {t("packages.card.hours", { hours: r.hours })}
              </div>
              <div className="pkg-price">{r.price_cents == null ? "—" : formatCents(r.price_cents)}</div>
              <div className="pkg-actions">
                <button className="btn sm" onClick={() => openEdit(r)}>
                  {t("packages.button.edit")}
                </button>
                <button className="btn sm danger" onClick={() => void deactivate(r)}>
                  {t("packages.button.deactivate")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {show && (
        <Modal title={edit ? t("packages.title.edit") : t("packages.title.create")} onClose={() => setShow(false)}>
          {formErr && <ErrorBox error={formErr} />}
          <div className="field">
            <label htmlFor="pkg-name">{t("packages.label.name")}</label>
            <input id="pkg-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="pkg-kind">{t("packages.label.kind")}</label>
            <select id="pkg-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="btw">{lessonKindLabel("btw")}</option>
              <option value="observation">{lessonKindLabel("observation")}</option>
              <option value="road_test">{lessonKindLabel("road_test")}</option>
              <option value="other">{lessonKindLabel("other")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="pkg-hours">{t("packages.label.hours")}</label>
            <input id="pkg-hours" type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pkg-price">{t("packages.label.price")}</label>
            <input id="pkg-price" inputMode="decimal" autoComplete="off" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="row">
            <button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>
              {t("packages.button.save")}
            </button>
            <button className="btn" onClick={() => setShow(false)}>
              {t("packages.button.cancel")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
