import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { deactivatePackage, friendly, listPackageCatalog, upsertPackageCatalog } from "../lib/api";
import { useSchool } from "../session";
import { lessonKindLabel } from "../lib/labels";
import type { PackageCatalog } from "../lib/types";
import { t } from "../l10n";
import { Card, Empty, ErrorBox, Loading, Modal, PageHeader } from "../components/ui";

export default function PackagesPage() {
  const schoolId = useSchool().school_id;
  const [rows, setRows] = useState<PackageCatalog[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [edit, setEdit] = useState<PackageCatalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [hours, setHours] = useState("6");
  const [price, setPrice] = useState("499");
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
    setPrice("499");
    setKind("btw");
    setShow(true);
  }
  function openEdit(r: PackageCatalog) {
    setEdit(r);
    setName(r.name);
    setHours(String(r.hours));
    setPrice(String(r.price));
    setKind(r.kind);
    setShow(true);
  }

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await upsertPackageCatalog(supabase, {
        id: edit?.id,
        schoolId,
        name: name.trim(),
        hours: Number(hours),
        price: Number(price),
        kind,
      });
      setShow(false);
      await load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(r: PackageCatalog) {
    if (!confirm(t("packages.hint.confirmDeactivate", { name: r.name }))) return;
    await deactivatePackage(supabase, schoolId, r.id);
    await load();
  }

  return (
    <>
      <PageHeader title={t("packages.title.page")} desc={t("packages.subtitle.text")}>
        <button className="btn primary with-icon" onClick={openNew}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          {t("packages.button.add")}
        </button>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={load} />}
      <Card title={t("packages.title.catalog")} count={rows?.length ?? 0}>
        {rows === null ? (
          <Loading />
        ) : !rows.length ? (
          <Empty>
            {t("packages.hint.empty")} {t("packages.hint.emptyNext")}
          </Empty>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t("packages.column.name")}</th>
                  <th>{t("packages.column.kind")}</th>
                  <th className="num">{t("packages.column.hours")}</th>
                  <th className="num">{t("packages.column.price")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{lessonKindLabel(r.kind)}</td>
                    <td className="num">{r.hours}</td>
                    <td className="num">${Number(r.price).toFixed(2)}</td>
                    <td className="row nowrap">
                      <button className="btn sm" onClick={() => openEdit(r)}>
                        {t("packages.button.edit")}
                      </button>
                      <button className="btn sm danger" onClick={() => void deactivate(r)}>
                        {t("packages.button.deactivate")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {show && (
        <Modal title={edit ? t("packages.title.edit") : t("packages.title.create")} onClose={() => setShow(false)}>
          <label>
            {t("packages.label.name")}
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            {t("packages.label.kind")}
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="btw">{lessonKindLabel("btw")}</option>
              <option value="observation">{lessonKindLabel("observation")}</option>
              <option value="road_test">{lessonKindLabel("road_test")}</option>
              <option value="other">{lessonKindLabel("other")}</option>
            </select>
          </label>
          <label>
            {t("packages.label.hours")}
            <input type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} />
          </label>
          <label>
            {t("packages.label.price")}
            <input type="number" min={0} step={0.01} value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <div className="row end">
            <button className="btn" onClick={() => setShow(false)}>
              {t("packages.button.cancel")}
            </button>
            <button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>
              {t("packages.button.save")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
