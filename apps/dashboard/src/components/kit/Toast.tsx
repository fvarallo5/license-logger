import { t } from "../../l10n/t";

export function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className="kit-toast" role="status">
      <p>{message}</p>
      <button type="button" className="btn sm" onClick={onDismiss}>
        {t("kit.toast.dismiss")}
      </button>
    </div>
  );
}
