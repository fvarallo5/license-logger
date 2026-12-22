import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { t } from "../l10n/t";
import { AttentionRows } from "../components/AttentionRows";
import { TaughtSkillsDialog } from "../components/SkillPicker";
import { submitLessonMark } from "./schedule/lessonActions";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "../components/ui";
import { SidePanel } from "../components/kit/SidePanel";
import { ProgressBar } from "../components/kit/ProgressBar";
import {
  friendly,
  lessonById,
  listCars,
  listLots,
  listPackageCatalog,
  profileNames,
  qboStatus,
  ruleProgress,
  schedule,
  studentNames,
} from "../lib/api";
import { capAttention, presentAttention } from "../lib/attention";
import { lessonStatusLabel, meetLabel } from "../lib/labels";
import { perms } from "../lib/perms";
import { supabase } from "../lib/supabase";
import { dayBounds, formatDate, formatTime, schoolTimeZone, zonedParts } from "../lib/time";
import type { Lesson, RuleProgress } from "../lib/types";
import { useAllMembers } from "../lib/useAllMembers";
import { useAttention } from "../lib/useAttention";
import { useSchool } from "../session";

const CHECKLIST_KEY = (schoolId: string) => `ll-setup-${schoolId}`;

type CheckState = {
  dismissed?: boolean;
  invite?: boolean;
  lot?: boolean;
  car?: boolean;
  package?: boolean;
  quickbooks?: boolean;
};

const SETUP = [
  { key: "invite" as const, label: "today.setup.label.invite" as const, to: "/school/staff", required: true },
  { key: "lot" as const, label: "today.setup.label.lot" as const, to: "/school/fleet?tab=lots", required: true },
  { key: "car" as const, label: "today.setup.label.car" as const, to: "/school/fleet", required: true },
  { key: "package" as const, label: "today.setup.label.package" as const, to: "/money/packages", required: true },
  { key: "quickbooks" as const, label: "today.setup.label.quickbooks" as const, to: "/school/settings/integrations", required: false },
];

function lessonMinutes(iso: string, zone: string): number {
  const parts = zonedParts(new Date(iso), zone);
  return parts.hour * 60 + parts.minute;
}

export default function TodayPage() {
  const membership = useSchool();
  const schoolId = membership.school_id;
  const zone = schoolTimeZone(membership.schools);
  const p = perms(membership);
  const attention = useAttention();
  const { members } = useAllMembers();
  const [params, setParams] = useSearchParams();
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [students, setStudents] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckState>({});
  const [progress, setProgress] = useState<RuleProgress | null>(null);
  const [extra, setExtra] = useState<{ id: string; lesson: Lesson | null } | null>(null);

  const { start: from, end: to } = useMemo(() => dayBounds(new Date(), zone), [zone]);

  useEffect(() => {
    try {
      setCheck(JSON.parse(localStorage.getItem(CHECKLIST_KEY(schoolId)) || "{}") as CheckState);
    } catch {
      setCheck({});
    }
  }, [schoolId]);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [ls, cars, lots, packs, connected, studentMap] = await Promise.all([
        schedule(supabase, schoolId, from, to),
        listCars(supabase, schoolId).catch(() => []),
        listLots(supabase, schoolId).catch(() => []),
        listPackageCatalog(supabase, schoolId).catch(() => []),
        qboStatus(supabase, schoolId).catch(() => null),
        studentNames(supabase, schoolId).catch(() => ({})),
      ]);
      setLessons(ls);
      setStudents(studentMap);
      const ids = [...new Set(ls.map((lesson) => lesson.instructor_id).filter(Boolean))];
      setNames(await profileNames(supabase, ids));
      const pinned = lots.some((lot) => lot.lat != null && lot.lng != null);
      const priced = packs.some((pack) => (pack.price_cents ?? 0) > 0);
      setCheck((prev) => {
        const next = {
          ...prev,
          invite: prev.invite || members.some((member) => member.role === "instructor" || member.role === "front_desk"),
          lot: prev.lot || pinned,
          car: prev.car || cars.length > 0,
          package: prev.package || priced,
          quickbooks: prev.quickbooks || connected != null,
        };
        localStorage.setItem(CHECKLIST_KEY(schoolId), JSON.stringify(next));
        return next;
      });
    } catch (e) {
      setErr(friendly(e));
      setLessons([]);
    }
  }, [schoolId, from, to, members]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleLessons = useMemo(() => {
    const rows = lessons ?? [];
    const mine = p.instructorOnly ? rows.filter((lesson) => lesson.instructor_id === membership.user_id) : rows;
    return [...mine].sort((a, b) => a.start_at.localeCompare(b.start_at));
  }, [lessons, p.instructorOnly, membership.user_id]);

  const nextLesson = visibleLessons.find(
    (lesson) => lesson.kind !== "blocked" && lesson.student_id && new Date(lesson.end_at).getTime() > Date.now(),
  );

  useEffect(() => {
    if (!p.instructorOnly || !nextLesson?.student_id) {
      setProgress(null);
      return;
    }
    let live = true;
    ruleProgress(supabase, nextLesson.student_id)
      .then((row) => {
        if (live) setProgress(row);
      })
      .catch(() => {
        if (live) setProgress(null);
      });
    return () => {
      live = false;
    };
  }, [p.instructorOnly, nextLesson?.student_id]);

  function saveCheck(next: CheckState) {
    setCheck(next);
    localStorage.setItem(CHECKLIST_KEY(schoolId), JSON.stringify(next));
  }

  const requiredLeft = SETUP.filter((step) => step.required && !check[step.key]).length;
  const showChecklist = p.manageSchool && !check.dismissed && requiredLeft > 0;
  const rows = capAttention(presentAttention(attention.items));
  const dateLabel = formatDate(new Date(), zone, { weekday: "long", month: "short", day: "numeric" });
  const colors = new Map(members.map((member) => [member.user_id, member.color]));
  const lessonId = params.get("lesson");
  const listed = lessons?.find((lesson) => lesson.id === lessonId) ?? null;

  useEffect(() => {
    if (!lessonId || lessons == null) return;
    if (lessons.some((lesson) => lesson.id === lessonId)) {
      setExtra(null);
      return;
    }
    let live = true;
    lessonById(supabase, schoolId, lessonId)
      .then((lesson) => {
        if (live) setExtra({ id: lessonId, lesson });
      })
      .catch(() => {
        if (live) setExtra({ id: lessonId, lesson: null });
      });
    return () => {
      live = false;
    };
  }, [lessonId, lessons, schoolId]);

  const openLesson = listed ?? (extra?.id === lessonId ? extra.lesson : null);
  const resolvingLesson = Boolean(lessonId) && listed == null && extra?.id !== lessonId;
  const nowMinutes = lessonMinutes(new Date().toISOString(), zone);
  const showNow = nowMinutes >= 7 * 60 && nowMinutes <= 21 * 60;

  function selectLesson(id: string) {
    const next = new URLSearchParams(params);
    next.set("panel", "lesson");
    next.set("lesson", id);
    setParams(next);
  }

  const [taught, setTaught] = useState<Lesson | null>(null);
  const [taughtBusy, setTaughtBusy] = useState(false);
  const [taughtErr, setTaughtErr] = useState<string | null>(null);

  async function commitTaught(skillIds: string[]): Promise<boolean> {
    if (!taught) return false;
    setTaughtBusy(true);
    setTaughtErr(null);
    try {
      await submitLessonMark(taught, "taught", skillIds, zone);
      setTaught(null);
      await Promise.all([load(), attention.refresh()]);
      return true;
    } catch (error) {
      setTaughtErr(friendly(error));
      return false;
    } finally {
      setTaughtBusy(false);
    }
  }

  if (lessons === null && !err) return <Loading label={t("today.list.hint.loading")} />;

  const totalReq = progress?.requirements.find((row) => row.key === "total");

  return (
    <>
      <PageHeader
        title={t("shell.title.today")}
        desc={t("today.page.summary", { date: dateLabel, lessons: visibleLessons.length, need: attention.total })}
      >
        {p.manageBoard ? (
          <Link className="btn primary" to="/schedule">
            {t("today.page.button.book")}
          </Link>
        ) : null}
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={() => void load()} />}
      {attention.error && <ErrorBox error={attention.error} onRetry={() => void attention.refresh()} />}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">{t("today.count.title.lessons")}</div>
          <div className="kpi-value" data-testid="kpi-lessons">
            {visibleLessons.length}
          </div>
          <Link className="kpi-link" to="/schedule">
            {t("today.count.button.schedule")}
          </Link>
        </div>
        <div className="kpi">
          <div className="kpi-label">{t("today.count.title.school")}</div>
          <div className="kpi-value" data-testid="kpi-school">
            {attention.signOffs}
          </div>
          <Link className="kpi-link" to="/sign-offs">
            {t("today.count.button.sign")}
          </Link>
        </div>
        {!p.instructorOnly ? (
          <div className="kpi">
            <div className="kpi-label">{t("today.count.title.family")}</div>
            <div className="kpi-value" data-testid="kpi-family">
              {attention.counts.find((row) => row.kind === "drive_waiting_family")?.total ?? 0}
            </div>
            <Link className="kpi-link" to="/sign-offs">
              {t("today.count.button.family")}
            </Link>
          </div>
        ) : null}
        {p.viewBilling ? (
          <div className="kpi">
            <div className="kpi-label">{t("today.count.title.outstanding")}</div>
            <div className="kpi-value" data-testid="kpi-outstanding">
              {attention.counts.find((row) => row.kind === "invoice_overdue")?.total ?? 0}
            </div>
            <Link className="kpi-link" to="/money/invoices">
              {t("today.count.button.invoices")}
            </Link>
          </div>
        ) : null}
      </div>

      <div className="today-grid">
        <Card
          title={t("shell.title.attention")}
          actions={
            <Link to="/attention" data-testid="attention-see-all">
              {t("attention.page.button.seeAll")}
            </Link>
          }
        >
          <AttentionRows rows={rows.shown} />
        </Card>
        <div className="today-side">
          {p.instructorOnly ? (
            <Card title={t("today.next.title")}>
              {!nextLesson?.student_id ? (
                <Empty>{t("today.next.hint.none")}</Empty>
              ) : (
                <>
                  <strong>{students[nextLesson.student_id] || t("attention.label.someone")}</strong>
                  <ProgressBar
                    have={(totalReq?.credited_minutes ?? 0) / 60}
                    need={(totalReq?.required_minutes ?? 0) / 60}
                    unit="h"
                    label={t("today.next.label.hours")}
                  />
                </>
              )}
            </Card>
          ) : null}
          <Card title={t("today.lessons.title")} actions={<Link to="/schedule">{t("today.count.button.schedule")}</Link>}>
            {!visibleLessons.length ? (
              <Empty>{t("today.lessons.hint.empty")}</Empty>
            ) : (
              <div className="today-tl">
                {visibleLessons.map((lesson, index) => {
                  const start = lessonMinutes(lesson.start_at, zone);
                  const prev = index === 0 ? 7 * 60 : lessonMinutes(visibleLessons[index - 1].start_at, zone);
                  const showLine = showNow && prev < nowMinutes && start >= nowMinutes;
                  const student = lesson.student_id ? students[lesson.student_id] : "";
                  const who = lesson.kind === "blocked" ? t("label.lessonKind.blocked") : student || t("attention.label.someone");
                  const instructor = names[lesson.instructor_id] || t("today.lessons.hint.instructor");
                  const color = colors.get(lesson.instructor_id) || "var(--brand)";
                  return (
                    <div key={lesson.id}>
                      {showLine ? (
                        <div className="today-now">{t("today.lessons.hint.now", { time: formatTime(new Date(), zone) })}</div>
                      ) : null}
                      <div className="today-slot">
                        <span className="today-hour">{formatTime(lesson.start_at, zone)}</span>
                        <button
                          type="button"
                          className="today-chip"
                          style={{ ["--chip" as string]: color }}
                          onClick={() => selectLesson(lesson.id)}
                        >
                          <b>{who}</b>
                          <small>
                            {lesson.meet ? t("today.lessons.hint.with", { instructor, meet: meetLabel(lesson.meet) }) : instructor}
                          </small>
                          <span className={`badge b-${lesson.status === "taught" ? "ok" : "info"}`}>
                            {lessonStatusLabel(lesson.status)}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
                {showNow && visibleLessons.every((lesson) => lessonMinutes(lesson.start_at, zone) < nowMinutes) ? (
                  <div className="today-now">{t("today.lessons.hint.now", { time: formatTime(new Date(), zone) })}</div>
                ) : null}
              </div>
            )}
          </Card>
        </div>
      </div>

      {showChecklist ? (
        <Card
          title={t("today.setup.title")}
          count={t("today.setup.hint.progress", { done: SETUP.filter((step) => check[step.key]).length, count: SETUP.length })}
          actions={
            <button type="button" className="btn sm ghost" onClick={() => saveCheck({ ...check, dismissed: true })}>
              {t("today.setup.button.dismiss")}
            </button>
          }
        >
          <ul className="checklist">
            {SETUP.map((step) => {
              const done = Boolean(check[step.key]);
              return (
                <li key={step.key} className={done ? "done" : ""}>
                  <span>{t(step.label)}</span>
                  {!done ? (
                    <Link className="btn sm" to={step.to}>
                      {t("today.setup.button.go")}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <SidePanel id="lesson" title={t("today.panel.title")}>
        {resolvingLesson ? (
          <Loading label={t("today.list.hint.loading")} />
        ) : !openLesson ? (
          <p>{t("today.panel.hint.missing")}</p>
        ) : (
          <div className="today-panel" data-testid="open-lesson" data-lesson-id={openLesson.id}>
            <p>
              <strong>
                {openLesson.student_id ? students[openLesson.student_id] || t("attention.label.someone") : t("label.lessonKind.blocked")}
              </strong>
            </p>
            <p className="muted">
              {t("today.panel.hint.meta", {
                time: formatTime(openLesson.start_at, zone),
                instructor: names[openLesson.instructor_id] || t("today.lessons.hint.instructor"),
                status: lessonStatusLabel(openLesson.status),
              })}
            </p>
            {openLesson.status === "booked" ? (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setTaughtErr(null);
                  setTaught(openLesson);
                }}
              >
                {t("today.panel.button.taught")}
              </button>
            ) : null}
            <p>
              <Link to="/schedule">{t("today.count.button.schedule")}</Link>
            </p>
          </div>
        )}
      </SidePanel>
      {taught ? (
        <TaughtSkillsDialog
          schoolId={schoolId}
          busy={taughtBusy}
          error={taughtErr}
          onClose={() => setTaught(null)}
          onCommit={commitTaught}
        />
      ) : null}
    </>
  );
}
