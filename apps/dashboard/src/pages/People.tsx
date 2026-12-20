import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { inviteToSchool, invitesPage, memberRateCents, membersPage, profileNames, revokeInvite } from "../lib/api";
import { usePaged } from "../lib/usePaged";
import { useSchool } from "../session";
import { perms } from "../lib/perms";
import { fmtDate, roleLabel } from "../lib/format";
import { label } from "../lib/labels";
import { daysUntil, dueTone } from "../lib/due";
import { formatCents } from "../lib/money";
import { schoolTimeZone } from "../lib/time";
import type { Member, Role } from "../lib/types";
import { t } from "../l10n";
import { InfoTip } from "../components/kit/InfoTip";
import { DataTable, type DataColumn } from "../components/kit/DataTable";
import { Badge, Card, Empty, ErrorBox, Loading, Modal, PageHeader, Pager } from "../components/ui";

/** "Expires in 12 days", "Expired 3 days ago". Tone is amber within 30 days, red once past. */
function licenseNote(days: number): { text: string; tone: "warn" | "bad" | "" } {
  const tone = dueTone(days);
  if (tone === "ok") return { text: "", tone: "" };
  if (days < 0) return { text: days === -1 ? t("people.label.expiredAgoOne") : t("people.label.expiredAgo", { days: -days }), tone };
  if (days === 0) return { text: t("people.label.expiresToday"), tone };
  return { text: days === 1 ? t("people.label.expiresInOne") : t("people.label.expiresIn", { days }), tone };
}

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
  const [rates, setRates] = useState<Record<string, number | null>>({});
  useEffect(() => {
    void profileNames(
      supabase,
      pg.rows.map((r) => r.user_id),
    ).then(setNames);
  }, [pg.rows]);
  useEffect(() => {
    if (!p.viewBilling) return;
    let live = true;
    void Promise.all(
      pg.rows.map((r) =>
        memberRateCents(supabase, schoolId, r.user_id)
          .catch(() => null)
          .then((cents) => [r.user_id, cents] as const),
      ),
    ).then((pairs) => {
      if (live) setRates(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [pg.rows, p.viewBilling, schoolId]);

  const columns = useMemo<DataColumn<Member>[]>(() => {
    const nameOf = (m: Member) => names[m.user_id] || m.user_id.slice(0, 8);
    const cols: DataColumn<Member>[] = [
      {
        id: "name",
        header: t("people.column.name"),
        sortValue: nameOf,
        cell: (m) => (
          <span className="staff-name">
            <span className="staff-dot" style={m.color ? { background: m.color } : undefined} aria-hidden />
            {nameOf(m)}
          </span>
        ),
      },
      { id: "role", header: t("people.column.role"), sortValue: (m) => roleLabel[m.role], cell: (m) => roleLabel[m.role] },
      {
        id: "license",
        header: t("people.column.license"),
        sortValue: (m) => m.license_expires ?? "9999",
        cell: (m) => {
          if (!m.license_expires) return "—";
          const note = licenseNote(daysUntil(m.license_expires, zone));
          return (
            <>
              {fmtDate(m.license_expires, zone)} {note.text && <Badge tone={note.tone}>{note.text}</Badge>}
            </>
          );
        },
      },
    ];
    if (p.viewBilling) {
      cols.push({
        id: "rate",
        header: t("people.column.rate"),
        sortValue: (m) => rates[m.user_id] ?? -1,
        cell: (m) => (rates[m.user_id] != null ? t("people.rate.hourly", { amount: formatCents(rates[m.user_id] as number) }) : "—"),
      });
    }
    return cols;
  }, [names, rates, zone, p.viewBilling]);

  return (
    <>
      <PageHeader title={t("people.title.page")} desc={t("people.hint.subtitle")}>
        <div className="seg" role="group" aria-label={t("people.column.role")}>
          {(["", "instructor", "front_desk", "admin"] as const).map((r) => (
            <button key={r} className={filter === r ? "on" : ""} aria-pressed={filter === r} onClick={() => setFilter(r)}>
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
      <Card title={t("people.title.staff")}>
        {pg.error ? (
          <ErrorBox error={pg.error} onRetry={pg.reload} />
        ) : pg.loading ? (
          <Loading />
        ) : !pg.rows.length ? (
          <Empty>{t("people.hint.empty")}</Empty>
        ) : (
          <DataTable
            rows={pg.rows}
            columns={columns}
            rowId={(m) => m.user_id}
            rowName={(m) => names[m.user_id] || m.user_id.slice(0, 8)}
            caption={t("people.table.caption")}
            hideCaption
            cardRender={(m) => {
              const note = m.license_expires ? licenseNote(daysUntil(m.license_expires, zone)) : null;
              return (
                <div className="stack">
                  <span className="staff-name">
                    <span className="staff-dot" style={m.color ? { background: m.color } : undefined} aria-hidden />
                    <strong>{names[m.user_id] || m.user_id.slice(0, 8)}</strong>
                  </span>
                  <div className="muted">{roleLabel[m.role]}</div>
                  {m.license_expires && (
                    <div>
                      {fmtDate(m.license_expires, zone)} {note?.text && <Badge tone={note.tone}>{note.text}</Badge>}
                    </div>
                  )}
                  {p.viewBilling && rates[m.user_id] != null && (
                    <div className="muted">{t("people.rate.hourly", { amount: formatCents(rates[m.user_id] as number) })}</div>
                  )}
                </div>
              );
            }}
          />
        )}
        <Pager {...pg} />
      </Card>
      {p.manageSchool && <Invites key={k} schoolId={schoolId} />}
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
        <table className="t" aria-label={t("people.table.invitesCaption")}>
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
                    aria-label={`${t("people.button.revoke")} ${i.email}`}
                    onClick={() => {
                      setErr(null);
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
