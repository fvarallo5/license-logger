import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { friendly, updateNotifySettings } from "../../lib/api";
import { useSession } from "../../session";
import type { NotifySettings, School } from "../../lib/types";
import { t } from "../../l10n";
import { Badge, Card, ErrorBox } from "../../components/ui";

type Key = keyof NotifySettings;

export function NotificationsSection({ school }: { school: School }) {
  const session = useSession();
  const [value, setValue] = useState<NotifySettings>(school.notify_settings);
  const [busy, setBusy] = useState<Key | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function flip(key: Key, on: boolean) {
    setBusy(key);
    setErr(null);
    try {
      await updateNotifySettings(supabase, school.id, { [key]: on });
      setValue((prev) => ({ ...prev, [key]: on }));
      await session.refreshSchools();
    } catch (x) {
      setErr(friendly(x));
    } finally {
      setBusy(null);
    }
  }

  const rows: { key: Key; title: string; desc: string }[] = [
    { key: "signoff_reminders", title: t("settings.notify.signoff.name"), desc: t("settings.notify.signoff.desc") },
    { key: "daily_digest", title: t("settings.notify.digest.name"), desc: t("settings.notify.digest.desc") },
  ];

  return (
    <Card title={t("settings.title.notifications")}>
      {err && <ErrorBox error={err} />}
      {rows.map((r) => (
        <div className="settings-toggle-row" key={r.key}>
          <input
            id={`notify-${r.key}`}
            type="checkbox"
            checked={value[r.key]}
            disabled={busy !== null}
            onChange={(e) => void flip(r.key, e.target.checked)}
          />
          <label className="grow" htmlFor={`notify-${r.key}`}>
            <strong>{r.title}</strong>
            <div className="muted">{r.desc}</div>
          </label>
        </div>
      ))}
      <div className="settings-toggle-row">
        <div className="grow">
          <strong>{t("settings.notify.invite.name")}</strong>
          <div className="muted">{t("settings.notify.invite.desc")}</div>
        </div>
        <Badge tone="ok">{t("settings.notify.always")}</Badge>
      </div>
    </Card>
  );
}
