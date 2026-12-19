import { t } from "../../l10n/t";

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="alert bad kit-error" role="alert">
      <p>{message}</p>
      <button type="button" className="btn sm" onClick={onRetry}>
        {t("kit.error.retry")}
      </button>
    </div>
  );
}
