import { useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { inviteToSchool, invitesPage, membersPage, profileNames, revokeInvite } from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool } from "../session";
import { perms } from "../lib/perms";
import { fmtDate, roleLabel } from "../lib/format";
import { label } from "../lib/labels";
import { formatCents } from "../lib/money";
import { schoolTimeZone } from "../lib/time";
import type { Role } from "../lib/types";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Pager } from "../components/ui";

export default function People() {
  const current = useSchool();
  const schoolId = current.school_id;
  const zone = schoolTimeZone(current.schools);
  const p = perms(current);
  const [filter, setFilter] = useState<Role | "">("");
  const [inviting, setInviting] = useState(false);
  const [k, setK] = useState(0);
  const pg = usePaged((c: number | null) => membersPage(supabase, schoolId, c ?? 0, filter || undefined), `${schoolId}:${filter}`);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    void profileNames(
      supabase,
      pg.rows.map((r) => r.user_id),
    ).then(setNames);
  }, [pg.rows]);
  const soon = (d: string | null) => d && new Date(d).getTime() - Date.now() < 30 * 864e5;

  return (
    <>
      <PageHeader title={t("people.title.page")} desc={t("people.hint.subtitle")}>
        <div className="seg">
          {(["", "instructor", "front_desk", "admin"] as const).map((r) => (
            <button key={r} className={filter === r ? "on" : ""} onClick={() => setFilter(r)}>
              {r ? roleLabel[r] : t("people.button.all")}
            </button>
          ))}
        </div>
        {p.manageSchool && (
          <button className="btn primary with-icon" onClick={() => setInviting(true)}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            {t("people.button.invite")}
          </button>
        )}
      </PageHeader>
      <div className="grid2">
        <Card title={t("people.title.staff")}>
          {pg.error ? (
            <ErrorBox error={pg.error} onRetry={pg.reload} />
          ) : pg.loading ? (
            <Loading />
          ) : !pg.rows.length ? (
            <Empty>{t("people.hint.empty")}</Empty>
          ) : (
            <table className="t">
              <thead>
                <tr>
                  <th>{t("people.column.name")}</th>
                  <th>{t("people.column.role")}</th>
                  <th>{t("people.column.license")}</th>
                  <th>{t("people.column.rate")}</th>
                </tr>
              </thead>
              <tbody>
                {pg.rows.map((m) => (
                  <tr key={m.user_id}>
                    <td>
                      <span
                        style={{
                          display: "inline-block",
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          background: m.color ?? "#CBD5E1",
                          marginRight: 6,
                        }}
                      />
                      {names[m.user_id] || <span className="mono">{m.user_id.slice(0, 8)}</span>}
                    </td>
                    <td>{roleLabel[m.role]}</td>
                    <td>
                      {m.license_expires ? (
                        <>
                          {fmtDate(m.license_expires, zone)}{" "}
                          {soon(m.license_expires) && (
                            <Badge tone={new Date(m.license_expires) < new Date() ? "bad" : "warn"}>
                              {new Date(m.license_expires) < new Date() ? t("people.label.expired") : t("people.label.expiring")}
                            </Badge>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num">
                      {m.hourly_rate_cents != null ? t("people.rate.hourly", { amount: formatCents(m.hourly_rate_cents) }) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pager {...pg} />
        </Card>
        {p.manageSchool && <Invites key={k} schoolId={schoolId} />}
      </div>
      {inviting && (
        <InviteModal
          schoolId={schoolId}
          onClose={() => setInviting(false)}
          onDone={() => {
            setInviting(false);
            setK((x) => x + 1);
          }}
        />
      )}
    </>
  );
}

function Invites({ schoolId }: { schoolId: string }) {
  const zone = schoolTimeZone(useSchool().schools);
  const pg = usePaged((c: number | null) => invitesPage(supabase, schoolId, c ?? 0), schoolId);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card title={t("people.title.invites")}>
      {err && <ErrorBox error={err} />}
      {pg.error ? (
        <ErrorBox error={pg.error} onRetry={pg.reload} />
      ) : pg.loading ? (
        <Loading />
      ) : !pg.rows.length ? (
        <Empty>{t("people.hint.noInvites")}</Empty>
      ) : (
        <table className="t">
          <tbody>
            {pg.rows.map((i) => (
              <tr key={i.id}>
                <td>
                  {i.email}
                  <div className="muted">
                    {label("role", i.role)}
                    {" · "}
                    {t("people.hint.expires", { date: fmtDate(i.expires_at, zone) })}
                  </div>
                </td>
                <td>
                  <button
                    className="btn sm danger"
                    onClick={() => {
                      revokeInvite(supabase, i.id)
                        .then(pg.reload)
                        .catch((e: Error) => setErr(e.message));
                    }}
                  >
                    {t("people.button.revoke")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager {...pg} />
      <InfoTip>{t("people.hint.invitees")}</InfoTip>
    </Card>
  );
}

function InviteModal({ schoolId, onClose, onDone }: { schoolId: string; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Exclude<Role, "owner">>("instructor");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await inviteToSchool(supabase, schoolId, email, role);
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("people.title.invite")} onClose={onClose}>
      <form onSubmit={submit}>
        {err && <ErrorBox error={err} />}
        <div className="field">
          <label htmlFor="ie">{t("people.label.email")}</label>
          <input id="ie" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ir">{t("people.label.role")}</label>
          <select id="ir" value={role} onChange={(e) => setRole(e.target.value as Exclude<Role, "owner">)}>
            <option value="instructor">{roleLabel.instructor}</option>
            <option value="front_desk">{roleLabel.front_desk}</option>
            <option value="admin">{roleLabel.admin}</option>
          </select>
        </div>
        <InfoTip>
          {t("people.hint.inviteNotSent")} {t("people.hint.inviteAsk")}
        </InfoTip>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {t("people.button.createInvite")}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t("people.button.cancel")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
