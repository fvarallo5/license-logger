import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { friendly, qboConnect, qboStatus, qboSyncNow } from "../lib/api";
import { useSchool } from "../session";
import { fmtDateTime } from "../lib/format";
import { label } from "../lib/labels";
import { schoolTimeZone } from "../lib/time";
import type { QboStatus } from "../lib/types";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { Badge, Card, ErrorBox, Loading, PageHeader } from "../components/ui";

const ENABLE = import.meta.env.VITE_ENABLE_QBO === "1";

export default function QuickBooks() {
  const current = useSchool();
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const [d, setD] = useState<QboStatus | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    qboStatus(supabase, schoolId)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  const conn = d && d.status && d.status !== "disconnected" ? d : null;

  async function connect() {
    setBusy(true);
    setNote(null);
    try {
      const r = await qboConnect(supabase, schoolId);
      if ("notDeployed" in r) {
        setNote(r.message);
        return;
      }
      window.location.href = r.url;
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setNote(null);
    try {
      await qboSyncNow(supabase, schoolId);
      setNote(t("qbo.label.syncQueued"));
      load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t("qbo.title.page")}
        desc={t("qbo.subtitle.text")}
        info={
          !ENABLE ? (
            <InfoTip>
              {t("qbo.hint.notTurnedOn")} {t("qbo.hint.askAdmin")}
            </InfoTip>
          ) : undefined
        }
      />
      {note && (
        <div className="alert warn" role="status">
          {note}
        </div>
      )}
      <Card
        title={t("qbo.title.connection")}
        actions={
          d === undefined ? null : conn ? (
            <Badge tone={conn.status === "active" || conn.status === "connected" ? "ok" : "warn"}>
              {label("qboConnectionStatus", conn.status)}
            </Badge>
          ) : (
            <Badge>{t("qbo.label.notConnected")}</Badge>
          )
        }
      >
        {err ? (
          <ErrorBox error={err} onRetry={load} />
        ) : d === undefined ? (
          <Loading />
        ) : conn ? (
          <>
            <dl className="kv">
              <dt>{t("qbo.label.company")}</dt>
              <dd>{conn.company_name ?? "—"}</dd>
              <dt>{t("qbo.label.lastSync")}</dt>
              <dd>{fmtDateTime(conn.last_sync_at, zone)}</dd>
              <dt>{t("qbo.label.queue")}</dt>
              <dd>
                {conn.queued === 1 ? t("qbo.queue.waitingOne") : t("qbo.queue.waitingMany", { count: conn.queued })}
                {" · "}
                {conn.failed === 1 ? t("qbo.queue.retryingOne") : t("qbo.queue.retryingMany", { count: conn.failed })}
                {" · "}
                {conn.dead > 0 ? (
                  <Badge tone="bad">
                    {conn.dead === 1 ? t("qbo.queue.attentionOne") : t("qbo.queue.attentionMany", { count: conn.dead })}
                  </Badge>
                ) : (
                  t("qbo.queue.stuck")
                )}
              </dd>
              {conn.last_error && (
                <>
                  <dt>{t("qbo.label.lastError")}</dt>
                  <dd className="muted">{conn.last_error}</dd>
                </>
              )}
            </dl>
            <div className="row" style={{ marginTop: "0.75rem" }}>
              <button className="btn primary" disabled={!ENABLE || busy} onClick={() => void syncNow()}>
                {t("qbo.button.sync")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{t("qbo.hint.disconnected")}</p>
            <button
              className="btn primary"
              disabled={!ENABLE || busy}
              title={ENABLE ? t("qbo.button.connectTitle") : t("qbo.button.connectDisabled")}
              onClick={() => void connect()}
            >
              {t("qbo.button.connect")}
            </button>
          </>
        )}
      </Card>
    </>
  );
}
