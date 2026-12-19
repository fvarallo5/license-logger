import { Empty, PageHeader } from "../components/ui";
import { t } from "../l10n/t";

export function HelpPage() {
  return (
    <>
      <PageHeader title={t("shell.title.help")} />
      <Empty>{t("shell.help.body")}</Empty>
    </>
  );
}

/** Booking requests move here in F06. Availability keeps today's Plan page. */
export function ScheduleRequestsPage() {
  return (
    <>
      <PageHeader title={t("shell.title.requests")} />
      <Empty>{t("shell.requests.body")}</Empty>
    </>
  );
}

/** School-wide instructor pay stays on Money. This page is one instructor's own earnings. */
export function MyPayPage() {
  return (
    <>
      <PageHeader title={t("shell.title.myPay")} />
      <Empty>{t("shell.myPay.body")}</Empty>
    </>
  );
}
