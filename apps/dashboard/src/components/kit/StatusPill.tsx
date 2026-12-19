import { label, type LabelGroup } from "../../lib/labels";
import { statusTone } from "../../lib/format";

export function StatusPill({ group, code }: { group: LabelGroup; code: string }) {
  const tone = statusTone(code);
  return <span className={`kit-pill${tone ? ` b-${tone}` : ""}`}>{label(group, code)}</span>;
}
