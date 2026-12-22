import type { StringKey } from "../l10n/t";
import { t } from "../l10n/t";

/** English catalog text for the built-in list. School-added labels are not in this map. */
const BUILTIN: Record<string, StringKey> = {
  "Parallel parking": "skill.label.parallelParking",
  "Angle parking": "skill.label.angleParking",
  "Perpendicular parking": "skill.label.perpendicularParking",
  "Backing up": "skill.label.backingUp",
  "Three-point turn": "skill.label.threePoint",
  "Lane changes": "skill.label.laneChanges",
  "Highway merging": "skill.label.highwayMerging",
  "Intersections and right of way": "skill.label.intersections",
  Roundabouts: "skill.label.roundabouts",
  "Residential streets": "skill.label.residential",
  "School zones": "skill.label.schoolZones",
  "Railroad crossings": "skill.label.railroad",
  "Night driving": "skill.label.nightDriving",
  "Rain or bad weather": "skill.label.rain",
};

/** Built-in skills use en.json. A school's own skill is shown exactly as typed. */
export function skillLabel(label: string, schoolOwned = false): string {
  if (schoolOwned) return label;
  const key = BUILTIN[label];
  return key ? t(key) : label;
}

/** A signed drive is locked. The picker stays off the screen. */
export function skillsLocked(status: string | null | undefined): boolean {
  return status === "signed" || status === "voided";
}
