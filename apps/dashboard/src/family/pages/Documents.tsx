import { Card } from "../../components/kit/Card";
import { InfoTip } from "../../components/kit/InfoTip";
import { NoticeBanner } from "../../components/kit/NoticeBanner";
import { PageHeader } from "../../components/kit/PageHeader";
import { t } from "../../l10n/t";
import { useExport, type ExportKind } from "../../pages/students/useExport";
import { useFamilyStudent } from "../context";

const DOCS: { kind: ExportKind; title: "family.documents.title.state" | "family.documents.title.hours" | "family.documents.title.csv" }[] =
  [
    { kind: "state", title: "family.documents.title.state" },
    { kind: "hours", title: "family.documents.title.hours" },
    { kind: "csv", title: "family.documents.title.csv" },
  ];

const HINTS = {
  state: "family.documents.hint.state",
  hours: "family.documents.hint.hours",
  csv: "family.documents.hint.csv",
} as const;

const BUTTONS = {
  state: "family.documents.button.state",
  hours: "family.documents.button.hours",
  csv: "family.documents.button.csv",
} as const;

export default function Documents() {
  const { student, name, self } = useFamilyStudent();
  const exp = useExport(student.id);
  return (
    <>
      <PageHeader title={t("family.title.documents")} desc={self ? t("family.documents.descSelf") : t("family.documents.desc", { name })} />
      {exp.notice ? <NoticeBanner tone={exp.notice.tone}>{exp.notice.text}</NoticeBanner> : null}
      <div className="family-docs">
        {DOCS.map((doc) => (
          <Card key={doc.kind} title={t(doc.title)} actions={<InfoTip>{t(HINTS[doc.kind])}</InfoTip>}>
            <button type="button" className="btn primary" disabled={exp.busy !== null} onClick={() => void exp.run(doc.kind)}>
              {exp.busy === doc.kind ? t("family.documents.button.busy") : t(BUTTONS[doc.kind])}
            </button>
          </Card>
        ))}
      </div>
    </>
  );
}
