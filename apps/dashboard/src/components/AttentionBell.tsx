import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell } from "lucide-react";
import { t } from "../l10n/t";
import { capAttention, presentAttention } from "../lib/attention";
import { useAttention } from "../lib/useAttention";
import { AttentionRows } from "./AttentionRows";

export function AttentionBell() {
  const { items, total } = useAttention();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const shown = capAttention(presentAttention(items)).shown;
  const label = total > 0 ? t("shell.bell.name", { count: total }) : t("shell.bell.label");
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [pathname, search, hash]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
    };
  }, [open]);

  return (
    <div className="bell-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn icon ghost bell-btn"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={20} strokeWidth={1.8} aria-hidden />
        {total > 0 ? (
          <span className="bell-count" data-testid="bell-count" aria-hidden>
            {total > 99 ? "99+" : String(total)}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="bell-pop" role="dialog" aria-labelledby={titleId}>
          <div className="bell-pop-head">
            <h2 id={titleId}>{t("shell.title.attention")}</h2>
            <Link to="/attention" onClick={() => setOpen(false)}>
              {t("attention.page.button.seeAll")}
            </Link>
          </div>
          <AttentionRows rows={shown} />
        </div>
      ) : null}
    </div>
  );
}
