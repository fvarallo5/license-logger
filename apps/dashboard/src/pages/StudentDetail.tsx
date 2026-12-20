import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { friendly, getStudent, profileNames, releaseStudent } from "../lib/api";
import { useSchool, useSession } from "../session";
import { perms } from "../lib/perms";
import { schoolTimeZone } from "../lib/time";
import { useLoad } from "../lib/useLoad";
import { t } from "../l10n";
import { PageHeader } from "../components/kit/PageHeader";
import { EmptyState } from "../components/kit/EmptyState";
import { ErrorState } from "../components/kit/ErrorState";
import { LoadingState } from "../components/kit/LoadingState";
import { NoticeBanner } from "../components/kit/NoticeBanner";
import { StatusPill } from "../components/kit/StatusPill";
import { Tabs, type KitTab } from "../components/kit/Tabs";
import { BillingTab, DocumentsTab, DrivesTab, FamilyTab, LessonsTab, OverviewTab, dayOnly } from "./students/StudentTabs";
import { useExport } from "./students/useExport";

export default function StudentDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const p = perms(useSession().current);
  const zone = schoolTimeZone(useSchool().schools);
  const load = useLoad(() => getStudent(supabase, id), id);
  const exporter = useExport(id);
  const [err, setErr] = useState<string | null>(null);
  const [instructor, setInstructor] = useState("");
  const student = load.data;

  useEffect(() => {
    const instructorId = student?.instructor_id;
    if (!instructorId) {
      setInstructor("");
      return;
    }
    let live = true;
    profileNames(supabase, [instructorId])
      .then((found) => {
        if (live) setInstructor(found[instructorId] ?? "");
      })
      .catch(() => {
        if (live) setInstructor("");
      });
    return () => {
      live = false;
    };
  }, [student?.instructor_id]);

  async function release() {
    if (!student || !confirm(t("student.release.hint.confirm", { name: student.first_name }))) return;
    try {
      await releaseStudent(supabase, student.id);
      nav("/students");
    } catch (e) {
      setErr(friendly(e));
    }
  }

  if (load.error) return <ErrorState message={load.error} onRetry={load.reload} />;
  if (load.loading) return <LoadingState />;
  if (!student)
    return (
      <EmptyState title={t("student.detail.title.missing")} action={<Link to="/students">{t("student.detail.button.back")}</Link>}>
        {t("student.detail.hint.missing")}
      </EmptyState>
    );

  const permit = dayOnly(student.permit_on, zone);
  const desc = student.user_id
    ? t("student.page.hint.connected", { state: student.state_code, date: permit })
    : t("student.page.hint.offline", { state: student.state_code, date: permit });
  const withInstructor = instructor ? `${desc} · ${t("student.page.hint.instructor", { name: instructor })}` : desc;

  const tabs: KitTab[] = [
    { id: "overview", label: t("student.tab.overview"), panel: <OverviewTab student={student} zone={zone} /> },
    { id: "drives", label: t("student.tab.drives"), panel: <DrivesTab studentId={student.id} zone={zone} /> },
    { id: "lessons", label: t("student.tab.lessons"), panel: <LessonsTab student={student} zone={zone} canBook={p.manageBoard} /> },
    ...(p.viewBilling ? [{ id: "billing", label: t("student.tab.billing"), panel: <BillingTab student={student} zone={zone} /> }] : []),
    { id: "family", label: t("student.tab.family"), panel: <FamilyTab student={student} canInvite={p.manageStudents} /> },
    {
      id: "documents",
      label: t("student.tab.documents"),
      panel: <DocumentsTab student={student} busy={exporter.busy} onExport={(kind) => void exporter.run(kind)} />,
    },
  ];

  return (
    <>
      <PageHeader title={`${student.first_name} ${student.last_name}`} desc={withInstructor}>
        <StatusPill group="seat" code={student.seat} />
        <Link className="btn" to="/students">
          ← {t("student.page.button.students")}
        </Link>
        <button type="button" className="btn" disabled={exporter.busy !== null} onClick={() => void exporter.run("state")}>
          {exporter.busy === "state" ? t("student.reports.button.building") : t("student.page.button.export")}
        </button>
        {p.manageStudents && student.user_id && (
          <button className="btn danger" onClick={() => void release()}>
            {t("student.release.button.open")}
          </button>
        )}
      </PageHeader>
      {err ? <ErrorState message={err} onRetry={() => setErr(null)} /> : null}
      {exporter.notice ? <NoticeBanner tone={exporter.notice.tone}>{exporter.notice.text}</NoticeBanner> : null}
      <Tabs tabs={tabs} label={t("student.tabs.name")} />
    </>
  );
}
