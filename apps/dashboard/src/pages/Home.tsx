import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, Car, ClipboardCheck, Package, MapPin, UserPlus, CheckCircle2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { friendly, listCars, listLots, listPackageCatalog, pendingDrivesPage, profileNames, schedule } from "../lib/api";
import { lessonKindLabel, lessonStatusLabel, meetLabel } from "../lib/labels";
import { dayBounds, formatTime, schoolTimeZone } from "../lib/time";
import { useAllMembers } from "../lib/useAllMembers";
import { useSchool } from "../session";
import { perms } from "../lib/perms";
import { Card, Empty, ErrorBox, Loading, PageHeader } from "../components/ui";
import { CalendarMapSplit } from "../components/CalendarMapSplit";
import type { Lesson } from "../lib/types";
import { t } from "../l10n";

const CHECKLIST_KEY = (schoolId: string) => `ll-setup-${schoolId}`;

type ChecklistState = {
  dismissed?: boolean;
  invite?: boolean;
  lot?: boolean;
  packages?: boolean;
  car?: boolean;
};

export default function HomePage() {
  const membership = useSchool();
  const schoolId = membership.school_id;
  const zone = schoolTimeZone(membership.schools);
  const schoolName = membership.schools?.name ?? t("home.page.label.yourSchool");
  const { members } = useAllMembers();
  const p = perms(membership);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [pendingN, setPendingN] = useState(0);
  const [carN, setCarN] = useState(0);
  const [dueCars, setDueCars] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [check, setCheck] = useState<ChecklistState>({});

  const { start: from, end: to } = useMemo(() => dayBounds(new Date(), zone), [zone]);

  useEffect(() => {
    try {
      setCheck(JSON.parse(localStorage.getItem(CHECKLIST_KEY(schoolId)) || "{}") as ChecklistState);
    } catch {
      setCheck({});
    }
  }, [schoolId]);

  function saveCheck(next: ChecklistState) {
    setCheck(next);
    localStorage.setItem(CHECKLIST_KEY(schoolId), JSON.stringify(next));
  }

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [ls, cars, lots, packs] = await Promise.all([
        schedule(supabase, schoolId, from, to),
        listCars(supabase, schoolId).catch(() => []),
        listLots(supabase, schoolId).catch(() => []),
        listPackageCatalog(supabase, schoolId).catch(() => []),
      ]);
      setLessons(ls);
      setCarN(cars.length);
      setDueCars(
        cars.filter((c) => {
          const dates = [c.ins_due, c.reg_due, c.inspect_due, c.service_due].filter(Boolean) as string[];
          return dates.some((d) => (new Date(d).getTime() - Date.now()) / 86400000 < 30);
        }).length,
      );
      const ids = [...new Set(ls.map((l) => l.instructor_id).filter(Boolean))] as string[];
      setNames(await profileNames(supabase, ids));
      if (p.reviewDrives) {
        const pd = await pendingDrivesPage(supabase, schoolId, null, 5);
        setPendingN(pd.rows.length);
      } else setPendingN(0);

      // auto-complete checklist from live data
      const pinned = lots.some((l) => l.lat != null && l.lng != null);
      const priced = packs.some((pk) => Number(pk.price) > 0);
      setCheck((prev) => {
        const next = {
          ...prev,
          invite: prev.invite || members.some((m) => m.role === "instructor" || m.role === "front_desk"),
          lot: prev.lot || pinned,
          packages: prev.packages || priced,
          car: prev.car || cars.length > 0,
        };
        localStorage.setItem(CHECKLIST_KEY(schoolId), JSON.stringify(next));
        return next;
      });
    } catch (e) {
      setErr(friendly(e));
      setLessons([]);
    }
  }, [schoolId, from, to, p.reviewDrives, members]);

  useEffect(() => {
    void load();
  }, [load]);

  const hour = new Date().getHours();
  const hello = hour < 12 ? t("home.page.title.morning") : hour < 17 ? t("home.page.title.afternoon") : t("home.page.title.evening");
  const items = [
    { key: "invite" as const, label: t("home.setup.label.invite"), to: "/people", icon: <UserPlus size={16} /> },
    { key: "lot" as const, label: t("home.setup.label.lot"), to: "/fleet", icon: <MapPin size={16} /> },
    { key: "packages" as const, label: t("home.setup.label.packages"), to: "/packages", icon: <Package size={16} /> },
    { key: "car" as const, label: t("home.setup.label.car"), to: "/fleet", icon: <Car size={16} /> },
  ];
  const remaining = items.filter((i) => !check[i.key]).length;
  const showChecklist = p.manageSchool && !check.dismissed && remaining > 0;

  if (lessons === null && !err) return <Loading label={t("home.list.hint.loading")} />;

  return (
    <>
      <PageHeader title={hello} desc={t("home.page.hint.glance", { school: schoolName })}>
        <Link className="btn primary" to="/board">
          {t("home.page.button.board")}
        </Link>
      </PageHeader>
      {err && <ErrorBox error={err} onRetry={() => void load()} />}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">
            <CalendarDays size={16} /> {t("home.kpi.label.lessons")}
          </div>
          <div className="kpi-value">{lessons?.length ?? 0}</div>
          <Link className="kpi-link" to="/board">
            {t("home.kpi.button.board")}
          </Link>
        </div>
        {p.reviewDrives && (
          <div className="kpi">
            <div className="kpi-label">
              <ClipboardCheck size={16} /> {t("home.kpi.label.signoffs")}
            </div>
            <div className="kpi-value">{pendingN}</div>
            <Link className="kpi-link" to="/drives">
              {t("home.kpi.button.review")}
            </Link>
          </div>
        )}
        {p.manageSchool && (
          <div className="kpi">
            <div className="kpi-label">
              <Car size={16} /> {t("home.kpi.label.fleet")}
            </div>
            <div className="kpi-value">{carN}</div>
            <div className="kpi-meta">{dueCars ? t("home.fleet.hint.due", { count: dueCars }) : t("home.fleet.label.clear")}</div>
          </div>
        )}
        <div className="kpi">
          <div className="kpi-label">
            <Package size={16} /> {t("home.kpi.label.setup")}
          </div>
          <div className="kpi-value">{showChecklist ? remaining : "✓"}</div>
          <div className="kpi-meta">{showChecklist ? t("home.setup.label.steps") : t("home.setup.label.ready")}</div>
        </div>
      </div>

      {lessons && (
        <CalendarMapSplit schoolId={schoolId} lessons={lessons} names={names} schoolCity={membership.schools?.city} defaultView="day" />
      )}

      {showChecklist && (
        <Card
          title={t("home.setup.title.card")}
          count={t("home.setup.hint.left", { count: remaining })}
          actions={
            <button type="button" className="btn sm ghost" onClick={() => saveCheck({ ...check, dismissed: true })}>
              {t("home.setup.button.dismiss")}
            </button>
          }
        >
          <ul className="checklist">
            {items.map((i) => {
              const done = !!check[i.key];
              return (
                <li key={i.key} className={done ? "done" : ""}>
                  <CheckCircle2 size={18} className={done ? "ok" : "muted"} />
                  <span>{i.label}</span>
                  {!done && (
                    <Link className="btn sm" to={i.to}>
                      {i.icon} {t("home.setup.button.go")}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card
        title={t("home.today.title.card")}
        count={lessons?.length ? `${lessons.length}` : undefined}
        actions={<Link to="/board">{t("home.today.button.board")}</Link>}
      >
        {!lessons?.length ? (
          <Empty>
            {t("home.today.hint.empty")} <Link to="/plan">{t("home.today.button.plan")}</Link>{" "}
            <Link to="/board">{t("home.today.button.open")}</Link>
          </Empty>
        ) : (
          <ul className="today-list">
            {lessons
              .slice()
              .sort((a, b) => a.start_at.localeCompare(b.start_at))
              .map((l) => {
                return (
                  <li key={l.id}>
                    <span className="today-time">{formatTime(l.start_at, zone)}</span>
                    <span className="today-body">
                      <strong>{l.kind ? lessonKindLabel(l.kind) : t("home.today.label.lesson")}</strong>
                      <span className="muted">
                        {names[l.instructor_id || ""] || t("home.today.label.instructor")}
                        {l.meet ? ` · ${meetLabel(l.meet)}` : ""}
                      </span>
                    </span>
                    <span
                      className={`badge b-${l.status === "taught" ? "ok" : l.status === "canceled" || l.status === "cancelled" ? "bad" : "info"}`}
                    >
                      {lessonStatusLabel(l.status)}
                    </span>
                  </li>
                );
              })}
          </ul>
        )}
      </Card>
    </>
  );
}
