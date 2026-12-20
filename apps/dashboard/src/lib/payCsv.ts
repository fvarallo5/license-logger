import { t } from "../l10n/t";
import { centsToDollarInput } from "./money";
import type { InstructorPayRow } from "./api";

/** Quote a cell, and defuse spreadsheet formulas (`=`, `+`, `-`, `@`) in text. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV for the Instructor Pay table. Amounts are plain dollars with two decimals; the total row comes from the server. */
export function instructorPayCsv(rows: readonly InstructorPayRow[], names: Record<string, string>, totalCents: number): string {
  const lines = [
    [t("payouts.column.instructor"), t("payouts.column.hours"), t("payouts.column.rate"), t("payouts.column.amount")].map(cell).join(","),
    ...rows.map((r) =>
      [
        cell(names[r.instructor_id] ?? r.instructor_id),
        r.hours.toFixed(2),
        centsToDollarInput(r.rate_cents),
        centsToDollarInput(r.amount_cents),
      ].join(","),
    ),
    [cell(t("payouts.row.total")), "", "", centsToDollarInput(totalCents)].join(","),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/** Save text as a file in the browser. */
export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
