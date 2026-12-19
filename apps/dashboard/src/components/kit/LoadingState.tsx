import { t } from "../../l10n/t";

export function LoadingState({ rows = 4 }: { rows?: number }) {
  return (
    <div className="kit-loading" role="status" aria-busy="true" aria-label={t("kit.loading")}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="kit-skel" />
      ))}
    </div>
  );
}
