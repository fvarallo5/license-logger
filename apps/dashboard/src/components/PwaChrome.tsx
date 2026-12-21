import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { t } from "../l10n/t";
import { pendingCount, subscribeOffline } from "../lib/offline";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

function useQueuedCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void pendingCount()
      .then((n) => alive && setCount(n))
      .catch(() => {});
    const off = subscribeOffline((detail) => setCount(detail.pending));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return count;
}

/** Shown while the browser is offline, and while saved lesson marks are still waiting to send. */
export function OfflineBanner() {
  const online = useOnline();
  const queued = useQueuedCount();
  if (online && queued === 0) return null;
  const queuedText = queued === 1 ? t("shell.offline.queuedOne") : t("shell.offline.queuedMany", { count: queued });
  return (
    <div className="offline-banner" role="status">
      {online ? null : <span>{t("shell.offline.banner")}</span>}
      {queued > 0 ? <strong className="offline-queued">{queuedText}</strong> : null}
    </div>
  );
}

/** Offline banner, update prompt (skipWaiting after confirm) and install affordance. */
export function PwaChrome() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  return (
    <>
      <OfflineBanner />
      {needRefresh || installEvt ? (
        <div className="pwa-toast" role="status">
          {needRefresh ? (
            <>
              <span>{t("pwa.message.updateReady")}</span>
              <div className="pwa-toast-actions">
                <button
                  className="btn sm primary"
                  onClick={() => {
                    void updateServiceWorker(true);
                    setNeedRefresh(false);
                  }}
                >
                  {t("pwa.button.reload")}
                </button>
                <button className="btn sm" onClick={() => setNeedRefresh(false)}>
                  {t("pwa.button.later")}
                </button>
              </div>
            </>
          ) : (
            <>
              <span>{t("pwa.message.install")}</span>
              <div className="pwa-toast-actions">
                <button
                  className="btn sm primary"
                  onClick={() => {
                    if (installEvt) void installEvt.prompt().then(() => setInstallEvt(null));
                  }}
                >
                  {t("pwa.button.install")}
                </button>
                <button className="btn sm" onClick={() => setInstallEvt(null)}>
                  {t("pwa.button.notNow")}
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
