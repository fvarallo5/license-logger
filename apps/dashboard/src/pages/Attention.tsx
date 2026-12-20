import { Link } from "react-router-dom";
import { t } from "../l10n/t";
import { AttentionRows } from "../components/AttentionRows";
import { Card, ErrorBox, PageHeader } from "../components/ui";
import { presentAttention } from "../lib/attention";
import { useAttention } from "../lib/useAttention";

export default function AttentionPage() {
  const attention = useAttention();
  const rows = presentAttention(attention.items);
  return (
    <>
      <PageHeader title={t("shell.title.attention")} desc={t("attention.page.hint", { need: attention.total })}>
        <Link className="btn" to="/">
          {t("shell.title.today")}
        </Link>
      </PageHeader>
      {attention.error ? <ErrorBox error={attention.error} onRetry={() => void attention.refresh()} /> : null}
      <Card title={t("shell.title.attention")}>
        <AttentionRows rows={rows} />
      </Card>
    </>
  );
}
