import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { friendly, qboConnect, qboDisconnect, qboStatus, qboSyncNow } from "../../lib/api";
import { useSchool } from "../../session";
import { fmtDateTime } from "../../lib/format";
import { label } from "../../lib/labels";
import { schoolTimeZone } from "../../lib/time";
import type { QboStatus } from "../../lib/types";
import { t } from "../../l10n";
import { ConfirmDialog } from "../../components/kit/ConfirmDialog";
import { EmptyState } from "../../components/kit/EmptyState";
import { Badge, Card, ErrorBox, Loading } from "../../components/ui";

const ENABLE = import.meta.env.VITE_ENABLE_QBO === "1";

export function IntegrationsSection() {
  if (!ENABLE) {
    return (
      <Card title={t("qbo.title.page")}>
        <EmptyState title={t("qbo.hint.unavailable")}>{t("qbo.hint.unavailableMore")}</EmptyState>
      </Card>
    );
  }
  return <QuickBooksCard />;
}

function QuickBooksCard() {
  const current = useSchool();
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const [d, setD] = useState<QboStatus | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(() => {
    setErr(null);
    qboStatus(supabase, schoolId)
      .then(setD)
      .catch((e: Error) => setErr(friendly(e)));
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  const conn = d && d.status && d.status !== "disconnected" ? d : null;
  const needsReauth = conn?.status === "needs_reauth";

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setNote(null);
    setErr(null);
    try {
      const done = await action();
      if (done) setNote(done);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  const connect = () =>
    run(async () => {
      const r = await qboConnect(supabase, schoolId);
      if ("notDeployed" in r) return r.message;
      window.location.href = r.url;
      return null;
    });

  const syncNow = () =>
    run(async () => {
      await qboSyncNow(supabase, schoolId);
      load();
      return t("qbo.label.syncQueued");
    });

  const disconnect = () => {
    setConfirming(false);
    return run(async () => {
      await qboDisconnect(supabase, schoolId);
      load();
      return t("qbo.label.disconnected");
    });
  };

  return (
    <Card
      title={t("qbo.title.page")}
      actions={
        d === undefined ? null : conn ? (
          <Badge tone={conn.status === "connected" || conn.status === "active" ? "ok" : "warn"}>
            {label("qboConnectionStatus", conn.status)}
          </Badge>
        ) : (
          <Badge>{t("qbo.label.notConnected")}</Badge>
        )
      }
    >
      {note && (
        <div className="alert warn" role="status">
          {note}
        </div>
      )}
      {err ? (
        <ErrorBox error={err} onRetry={load} />
      ) : d === undefined ? (
        <Loading />
      ) : conn ? (
        <>
          {needsReauth && <p>{t("qbo.hint.needsReauth")}</p>}
          <dl className="kv">
            <dt>{t("qbo.label.company")}</dt>
            <dd>{conn.company_name ?? "—"}</dd>
            <dt>{t("qbo.label.lastSync")}</dt>
            <dd>{conn.last_sync_at ? fmtDateTime(conn.last_sync_at, zone) : t("qbo.label.neverSynced")}</dd>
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
            {needsReauth ? (
              <button className="btn primary" disabled={busy} onClick={() => void connect()}>
                {t("qbo.button.connect")}
              </button>
            ) : (
              <button className="btn primary" disabled={busy} onClick={() => void syncNow()}>
                {t("qbo.button.sync")}
              </button>
            )}
            <button className="btn danger" disabled={busy} onClick={() => setConfirming(true)}>
              {t("qbo.button.disconnect")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{t("qbo.hint.disconnected")}</p>
          <button className="btn primary" disabled={busy} onClick={() => void connect()}>
            {t("qbo.button.connect")}
          </button>
        </>
      )}
      {confirming && (
        <ConfirmDialog
          title={t("qbo.confirm.title")}
          body={t("qbo.confirm.body")}
          confirmLabel={t("qbo.button.disconnect")}
          danger
          onConfirm={() => void disconnect()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Card>
  );
}
