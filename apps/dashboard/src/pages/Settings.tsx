import type { ReactNode } from "react";
import { useLocation, Link } from "react-router-dom";
import { useSchool } from "../session";
import { t } from "../l10n";
import { ErrorBox, PageHeader } from "../components/ui";
import { ProfileSection, BookingSection } from "./settings/SchoolForms";
import { IntegrationsSection } from "./settings/Integrations";
import { NotificationsSection } from "./settings/Notifications";
import { SkillsSection } from "./settings/SkillsSection";
import { DangerSection, LessonTypesSection } from "./settings/Static";

export const SECTIONS = ["profile", "booking", "skills", "lessonTypes", "integrations", "notifications", "danger"] as const;
export type SectionId = (typeof SECTIONS)[number];

const MENU: Record<SectionId, string> = {
  profile: t("settings.menu.profile"),
  booking: t("settings.menu.booking"),
  skills: t("settings.menu.skills"),
  lessonTypes: t("settings.menu.lessonTypes"),
  integrations: t("settings.menu.integrations"),
  notifications: t("settings.menu.notifications"),
  danger: t("settings.menu.danger"),
};

const INTEGRATIONS_PATH = "/school/settings/integrations";
const SETTINGS_PATH = "/school/settings";

function pathFor(id: SectionId): string {
  if (id === "integrations") return INTEGRATIONS_PATH;
  return id === "profile" ? SETTINGS_PATH : `${SETTINGS_PATH}?section=${id}`;
}

/** The integrations page keeps its own address; every other section lives in `?section=`. */
export function sectionFor(pathname: string, search: string): SectionId {
  if (pathname.startsWith(INTEGRATIONS_PATH)) return "integrations";
  const raw = new URLSearchParams(search).get("section");
  return SECTIONS.find((id) => id === raw && id !== "integrations") ?? "profile";
}

export default function Settings() {
  const current = useSchool();
  const location = useLocation();
  const school = current.schools;
  if (!school) return <ErrorBox error={t("settings.error.load")} />;
  const section = sectionFor(location.pathname, location.search);
  const panels: Record<SectionId, ReactNode> = {
    profile: <ProfileSection school={school} />,
    booking: <BookingSection school={school} />,
    skills: <SkillsSection schoolId={school.id} />,
    lessonTypes: <LessonTypesSection />,
    integrations: <IntegrationsSection />,
    notifications: <NotificationsSection school={school} />,
    danger: <DangerSection />,
  };
  return (
    <>
      <PageHeader title={t("settings.title.page")} desc={t("settings.hint.subtitle")} />
      <div className="settings-layout">
        <nav className="settings-menu" aria-label={t("settings.menu.label")}>
          {SECTIONS.map((id) => (
            <Link
              key={id}
              to={pathFor(id)}
              aria-current={id === section ? "page" : undefined}
              className={id === "danger" ? "is-danger" : undefined}
            >
              {MENU[id]}
            </Link>
          ))}
        </nav>
        <div>{panels[section]}</div>
      </div>
    </>
  );
}
