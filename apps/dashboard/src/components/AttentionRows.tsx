import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, Car, ClipboardCheck, FileWarning, Star, UserRound, type LucideIcon } from "lucide-react";
import { t } from "../l10n/t";
import {
  attentionAction,
  attentionActionKey,
  attentionRowRoute,
  attentionText,
  attentionWhen,
  type AttentionKind,
  type AttentionRow,
} from "../lib/attention";

const ICONS: Record<AttentionKind, LucideIcon> = {
  car_due: Car,
  drive_waiting_family: ClipboardCheck,
  drive_waiting_school: ClipboardCheck,
  invoice_overdue: FileWarning,
  lesson_no_car: AlertTriangle,
  lesson_unmarked: AlertTriangle,
  request_new: CalendarClock,
  staff_license_expiring: UserRound,
  student_milestone: Star,
};

function whenLabel(happenedAt: string): string {
  const when = attentionWhen(happenedAt, new Date());
  if (when.key === "attention.time.now") return t("attention.time.now");
  if (when.key === "attention.time.minutes") return t("attention.time.minutes", { count: when.count });
  if (when.key === "attention.time.hours") return t("attention.time.hours", { count: when.count });
  return t("attention.time.days", { count: when.count });
}

export function AttentionRows({ rows }: { rows: readonly AttentionRow[] }) {
  if (!rows.length) return <p className="muted">{t("attention.empty.hint")}</p>;
  return (
    <ul className="attn-list">
      {rows.map((row) => {
        const Icon = ICONS[row.kind];
        const action = t(attentionActionKey[attentionAction(row.kind)]);
        const summary = attentionText(row);
        return (
          <li key={row.grouped ? `${row.kind}:${row.args.student_id ?? row.entityId}` : row.id} className="attn-row">
            <span className={row.severity === "high" ? "attn-ico bad" : "attn-ico"} aria-hidden>
              <Icon size={16} strokeWidth={1.8} />
            </span>
            <span className="attn-copy">
              <strong>{summary}</strong>
              <small>{whenLabel(row.happenedAt)}</small>
            </span>
            <Link
              className={row.kind === "drive_waiting_school" || row.kind === "lesson_unmarked" ? "btn sm primary" : "btn sm"}
              to={attentionRowRoute(row)}
              data-testid="attention-action"
              data-kind={row.kind}
            >
              {action}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
