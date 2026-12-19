import { t } from "../../l10n/t";

function amount(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function ProgressBar({ have, need, unit, label }: { have: number; need: number; unit?: string; label?: string }) {
  const safeNeed = need > 0 ? need : 0;
  const pct = safeNeed > 0 ? Math.min(100, Math.round((have / safeNeed) * 100)) : 100;
  const left = Math.max(0, safeNeed - have);
  const done = safeNeed === 0 || left <= 0;
  const still = done
    ? t("kit.progress.met")
    : unit
      ? t("kit.progress.stillNeededUnit", { left: amount(left), unit })
      : t("kit.progress.stillNeeded", { left: amount(left) });
  return (
    <div className="kit-progress">
      <div
        className={`bar${done ? " done" : ""}`}
        role="progressbar"
        aria-label={label ? `${label}. ${still}` : still}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${pct}%` }} />
      </div>
      <span className="kit-progress-note">{still}</span>
    </div>
  );
}
