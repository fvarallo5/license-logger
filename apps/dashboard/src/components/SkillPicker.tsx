import { useEffect, useState } from "react";
import { InfoTip } from "./kit/InfoTip";
import { ErrorBox, Loading, Modal } from "./ui";
import { t } from "../l10n";
import { friendly, listVisibleSkills, type CatalogSkill } from "../lib/api";
import { skillLabel } from "../lib/skills";
import { supabase } from "../lib/supabase";

/** Small pills for a drive's practiced skills. Built-ins use the catalog wording. */
export function SkillPills({ labels }: { labels: readonly string[] | null | undefined }) {
  const list = labels ?? [];
  if (!list.length) return null;
  return (
    <span className="skill-pills">
      {list.map((label) => (
        <span key={label} className="pill light">
          {skillLabel(label)}
        </span>
      ))}
    </span>
  );
}

export function SkillPicker({
  schoolId,
  selected,
  onChange,
  onSave,
  onSkip,
  busy = false,
  locked = false,
}: {
  schoolId: string | null;
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  onSave?: () => void;
  onSkip?: () => void;
  busy?: boolean;
  /** Signed drives keep the picker off the screen. The server refuses the save too. */
  locked?: boolean;
}) {
  const [skills, setSkills] = useState<CatalogSkill[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (locked) return;
    let live = true;
    listVisibleSkills(supabase, schoolId)
      .then((rows) => {
        if (live) setSkills(rows);
      })
      .catch((error: unknown) => {
        if (live) setErr(friendly(error));
      });
    return () => {
      live = false;
    };
  }, [schoolId, locked]);

  if (locked) return null;

  function toggle(id: string) {
    if (busy) return;
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  return (
    <div className="skill-picker" data-testid="skill-picker">
      {err ? <ErrorBox error={err} /> : null}
      <InfoTip>{t("skill.picker.hint.body")}</InfoTip>
      {skills === null && !err ? <Loading label={t("skill.picker.hint.loading")} /> : null}
      {skills && !skills.length ? <p className="muted">{t("skill.picker.hint.empty")}</p> : null}
      {skills && skills.length ? (
        <div className="skill-chips" role="group" aria-label={t("skill.picker.label.choices")}>
          {skills.map((skill) => {
            const on = selected.includes(skill.id);
            return (
              <button
                key={skill.id}
                type="button"
                className={on ? "skill-chip is-on" : "skill-chip"}
                aria-pressed={on}
                disabled={busy}
                onClick={() => toggle(skill.id)}
              >
                {skillLabel(skill.label, skill.school_id !== null)}
              </button>
            );
          })}
        </div>
      ) : null}
      {onSave || onSkip ? (
        <div className="row">
          {onSave ? (
            <button type="button" className="btn primary" disabled={busy || selected.length === 0} onClick={onSave}>
              {t("skill.picker.button.save")}
            </button>
          ) : null}
          {onSkip ? (
            <button type="button" className="btn" disabled={busy} onClick={onSkip}>
              {t("skill.picker.button.skip")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Mark taught: pick skills, or skip and only mark the lesson. */
export function TaughtSkillsDialog({
  schoolId,
  busy,
  error,
  onClose,
  onCommit,
}: {
  schoolId: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCommit: (skillIds: string[]) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <Modal title={t("skill.picker.title")} onClose={onClose}>
      {error ? <ErrorBox error={error} /> : null}
      <SkillPicker
        schoolId={schoolId}
        selected={selected}
        onChange={setSelected}
        busy={busy}
        onSave={() => void onCommit(selected).then((ok) => ok && onClose())}
        onSkip={() => void onCommit([]).then((ok) => ok && onClose())}
      />
    </Modal>
  );
}
