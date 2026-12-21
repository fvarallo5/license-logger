import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { SidePanel } from "./kit/SidePanel";
import { LoadingState } from "./kit/LoadingState";
import { t } from "../l10n/t";
import { friendly, getStudent } from "../lib/api";
import { label } from "../lib/labels";
import { formatDate, schoolTimeZone } from "../lib/time";
import { supabase } from "../lib/supabase";
import type { Membership, Student } from "../lib/types";

const CLEAR = ["student"] as const;

/** Student detail in a side panel, opened by `?panel=student&student=<id>` (search results use it). */
export function StudentPanel({ member }: { member: Membership }) {
  const [params] = useSearchParams();
  const open = params.get("panel") === "student";
  const id = open ? (params.get("student") ?? "") : "";
  const [student, setStudent] = useState<Student | null>(null);
  const [loaded, setLoaded] = useState("");
  const zone = schoolTimeZone(member.schools);

  useEffect(() => {
    if (!id) return;
    let live = true;
    getStudent(supabase, id)
      .then((row) => {
        if (!live) return;
        setStudent(row && row.school_id === member.school_id ? row : null);
        setLoaded(id);
      })
      .catch((error: unknown) => {
        void friendly(error);
        if (!live) return;
        setStudent(null);
        setLoaded(id);
      });
    return () => {
      live = false;
    };
  }, [id, member.school_id]);

  const ready = loaded === id;
  const name = student && ready ? `${student.first_name} ${student.last_name}`.trim() : t("search.student.title");

  return (
    <SidePanel id="student" title={name} clear={CLEAR}>
      {!ready ? (
        <LoadingState rows={3} />
      ) : !student ? (
        <p>{t("search.student.hint.missing")}</p>
      ) : (
        <div className="student-panel" data-testid="student-panel">
          <dl className="search-facts">
            <dt>{t("search.student.label.joinCode")}</dt>
            <dd>{student.join_code}</dd>
            <dt>{t("search.student.label.seat")}</dt>
            <dd>{label("seat", student.seat)}</dd>
            {student.permit_on ? (
              <>
                <dt>{t("search.student.label.permit")}</dt>
                <dd>{formatDate(student.permit_on, zone)}</dd>
              </>
            ) : null}
          </dl>
          <Link className="btn primary" to={`/students/${student.id}`}>
            {t("search.student.button.open")}
          </Link>
        </div>
      )}
    </SidePanel>
  );
}
