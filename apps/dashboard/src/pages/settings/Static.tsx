import { lessonKindLabels } from "../../lib/labels";
import { t } from "../../l10n";
import { InfoTip } from "../../components/kit/InfoTip";
import { EmptyState } from "../../components/kit/EmptyState";
import { Card } from "../../components/ui";

/** Lesson types are fixed in the database today, so this is a read-only list. */
export function LessonTypesSection() {
  return (
    <Card title={t("settings.title.lessonTypes")} actions={<InfoTip>{t("settings.message.lessonTypes")}</InfoTip>}>
      <ul className="plain-list">
        {Object.entries(lessonKindLabels)
          .filter(([code]) => code !== "blocked")
          .map(([code, name]) => (
            <li key={code}>{name}</li>
          ))}
      </ul>
    </Card>
  );
}

/** No destructive school actions exist yet, so this says so instead of showing dead buttons. */
export function DangerSection() {
  return (
    <Card title={t("settings.title.danger")}>
      <EmptyState title={t("settings.title.dangerEmpty")}>{t("settings.message.dangerEmpty")}</EmptyState>
    </Card>
  );
}
