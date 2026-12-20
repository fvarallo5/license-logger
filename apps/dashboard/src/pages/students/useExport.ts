import { useState } from "react";
import { exportReport } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { t } from "../../l10n";

export type ExportNotice = { tone: "info" | "warn" | "bad"; text: string };
export type ExportKind = "state" | "hours" | "csv";

const REQUESTS = {
  state: { format: "pdf", layout: "state" },
  hours: { format: "pdf", layout: "report" },
  csv: { format: "csv", layout: "report" },
} as const;

/** Runs an export and turns every outcome into one plain message. A server that isn't switched on says so without naming anything. */
export function useExport(studentId: string) {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [notice, setNotice] = useState<ExportNotice | null>(null);
  async function run(kind: ExportKind) {
    setBusy(kind);
    setNotice(null);
    try {
      const result = await exportReport(supabase, { student_id: studentId, ...REQUESTS[kind] });
      if (result.ok) {
        window.open(result.url, "_blank", "noopener");
        setNotice({ tone: "info", text: t("student.reports.hint.started") });
      } else setNotice({ tone: result.notDeployed ? "warn" : "bad", text: result.message });
    } catch (e) {
      setNotice({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }
  return { busy, notice, run, dismiss: () => setNotice(null) };
}
