import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, ErrorBox, Loading } from "../../components/ui";
import { InfoTip } from "../../components/kit/InfoTip";
import { t } from "../../l10n";
import { addSchoolSkill, friendly, listSkillAdmin, setBuiltinHidden, type CatalogSkill } from "../../lib/api";
import { skillLabel } from "../../lib/skills";
import { supabase } from "../../lib/supabase";

/** Owner and admin catalog: add a school skill, or hide a built-in. */
export function SkillsSection({ schoolId }: { schoolId: string }) {
  const [rows, setRows] = useState<CatalogSkill[] | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const page = await listSkillAdmin(supabase, schoolId);
    setRows(page.skills);
    setHidden(page.hidden);
  }, [schoolId]);

  useEffect(() => {
    let live = true;
    listSkillAdmin(supabase, schoolId)
      .then((page) => {
        if (!live) return;
        setRows(page.skills);
        setHidden(page.hidden);
      })
      .catch((error: unknown) => {
        if (live) setErr(friendly(error));
      });
    return () => {
      live = false;
    };
  }, [schoolId]);

  async function add(event: FormEvent) {
    event.preventDefault();
    const next = label.trim();
    if (!next) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await addSchoolSkill(supabase, schoolId, next);
      setLabel("");
      setMsg(t("settings.skills.hint.added"));
      await reload();
    } catch (error) {
      setErr(friendly(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(skill: CatalogSkill) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await setBuiltinHidden(supabase, schoolId, skill.id, !hidden.has(skill.id));
      await reload();
    } catch (error) {
      setErr(friendly(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={t("settings.title.skills")}>
      <InfoTip>{t("settings.skills.hint.body")}</InfoTip>
      {msg ? (
        <div className="alert ok" role="status">
          {msg}
        </div>
      ) : null}
      {err ? <ErrorBox error={err} /> : null}
      <form onSubmit={(event) => void add(event)} style={{ maxWidth: 560 }}>
        <div className="field">
          <label htmlFor="school-skill">{t("settings.skills.label.new")}</label>
          <input id="school-skill" value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} />
        </div>
        <button className="btn primary" disabled={busy || !label.trim()}>
          {t("settings.skills.button.add")}
        </button>
      </form>
      {rows === null && !err ? <Loading label={t("skill.picker.hint.loading")} /> : null}
      {rows && !rows.length ? <p className="muted">{t("settings.skills.hint.empty")}</p> : null}
      {rows && rows.length ? (
        <ul className="skill-progress" aria-label={t("settings.skills.label.list")}>
          {rows.map((skill) => {
            const schoolOwned = skill.school_id !== null;
            const isHidden = hidden.has(skill.id);
            const name = skillLabel(skill.label, schoolOwned);
            return (
              <li key={skill.id} className="skill-admin-row">
                <span>
                  <span>{name}</span>
                  <span className="muted"> · {schoolOwned ? t("settings.skills.hint.school") : t("settings.skills.hint.builtin")}</span>
                  {isHidden ? <span className="muted">{t("settings.skills.hint.hidden")}</span> : null}
                </span>
                {schoolOwned ? null : (
                  <button
                    type="button"
                    className="btn sm"
                    disabled={busy}
                    aria-label={isHidden ? t("settings.skills.label.show", { name }) : t("settings.skills.label.hide", { name })}
                    onClick={() => void toggle(skill)}
                  >
                    {isHidden ? t("settings.skills.button.show") : t("settings.skills.button.hide")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Card>
  );
}
