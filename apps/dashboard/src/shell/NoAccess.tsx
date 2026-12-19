import { Empty, PageHeader } from "../components/ui";
import { t } from "../l10n/t";

/** Placeholder until F03 ships the shared NoAccess state. */
export function NoAccess() {
  return (
    <>
      <PageHeader title={t("shell.noAccess.title")} lockTitle />
      <Empty>{t("shell.noAccess.body")}</Empty>
    </>
  );
}
