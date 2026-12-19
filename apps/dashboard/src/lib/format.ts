import { t } from "../l10n/t";
import { roleLabel } from "./labels";
import { formatDate, formatDateTime } from "./time";

export const hrs = (minutes: number | null | undefined) => `${((minutes ?? 0) / 60).toFixed(1)} h`;

export const fmtDate = (iso: string | null | undefined, timeZone: string) => (iso ? formatDate(iso, timeZone) : "—");

export const fmtDateTime = (iso: string | null | undefined, timeZone: string) => (iso ? formatDateTime(iso, timeZone) : "—");

export const fullName = (p: { first_name?: string; last_name?: string } | null | undefined) =>
  p ? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || t("format.label.unnamed") : t("kit.status.unknown");

/** Badge color for any row status used across drives, requests and lessons. */
export function statusTone(status: string): "ok" | "warn" | "bad" | "info" | "" {
  if (["signed", "accepted", "completed", "taught", "active"].includes(status)) return "ok";
  if (status === "pending") return "warn";
  if (["rejected", "voided", "declined", "cancelled", "no_show", "expired"].includes(status)) return "bad";
  if (status === "booked" || status === "in_lesson") return "info";
  return "";
}

export { roleLabel };
