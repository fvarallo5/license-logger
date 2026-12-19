import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { t } from "../l10n/t";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

/** Update prompt (skipWaiting after confirm) + install affordance. */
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

  if (!needRefresh && !installEvt) return null;

  return (
    <div className="pwa-toast" role="status">
      {needRefresh ? (
        <>
          <span>{t("pwa.message.updateReady")}</span>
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
        </>
      ) : (
        <>
          <span>{t("pwa.message.install")}</span>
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
        </>
      )}
    </div>
  );
}
