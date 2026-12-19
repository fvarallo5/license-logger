import { t } from "../../l10n/t";

export type FilterChip = { id: string; label: string; selected: boolean };

export function FilterChips({ chips, onToggle, label }: { chips: readonly FilterChip[]; onToggle: (id: string) => void; label?: string }) {
  return (
    <div className="kit-chips" role="group" aria-label={label ?? t("kit.filters.label")}>
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={chip.selected}
          className={chip.selected ? "is-on" : ""}
          onClick={() => onToggle(chip.id)}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
