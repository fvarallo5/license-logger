import { t } from "../../l10n/t";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";

export function NoAccess() {
  return (
    <>
      <PageHeader title={t("shell.noAccess.title")} lockTitle />
      <EmptyState title={t("shell.noAccess.title")}>{t("shell.noAccess.body")}</EmptyState>
    </>
  );
}
