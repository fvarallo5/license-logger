import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { t } from "../l10n/t";
import { deskSearch, friendly } from "../lib/api";
import { clearRecent, hitItems, matchPages, readRecent, writeRecent, type SearchItem, type SearchKind } from "../lib/deskSearchModel";
import { supabase } from "../lib/supabase";
import type { Membership } from "../lib/types";

const DEBOUNCE_MS = 180;

type Group = { id: string; header: string; items: SearchItem[] };

const KIND_HEADER: Record<SearchKind, "search.header.pages" | "search.header.students" | "search.header.staff" | "search.header.cars"> = {
  page: "search.header.pages",
  student: "search.header.students",
  staff: "search.header.staff",
  car: "search.header.cars",
};

const KIND_ORDER: SearchKind[] = ["page", "student", "staff", "car"];

export function SearchPalette({ member, userId, onClose }: { member: Membership; userId: string; onClose: () => void }) {
  const schoolId = member.school_id;
  const navigate = useNavigate();
  const location = useLocation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [recentTick, setRecentTick] = useState(0);
  const trimmed = query.trim();
  const searching = trimmed.length >= 2;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    if (!searching) {
      setHits([]);
      setBusy(false);
      setFailed(false);
      return;
    }
    let live = true;
    setBusy(true);
    const timer = window.setTimeout(() => {
      deskSearch(supabase, schoolId, trimmed)
        .then((rows) => {
          if (!live) return;
          setHits(hitItems(rows, member));
          setFailed(false);
        })
        .catch((error: unknown) => {
          void friendly(error);
          if (!live) return;
          setHits([]);
          setFailed(true);
        })
        .finally(() => {
          if (live) setBusy(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [searching, trimmed, schoolId, member]);

  const recent = useMemo(
    () => (searching ? [] : readRecent(userId, schoolId, member)),
    // recentTick re-reads storage after "Clear recent".
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searching, userId, schoolId, member, recentTick],
  );

  const groups: Group[] = useMemo(() => {
    if (!searching) {
      return recent.length ? [{ id: "recent", header: t("search.header.recent"), items: recent }] : [];
    }
    const all = [...matchPages(member, trimmed), ...hits];
    return KIND_ORDER.map((kind) => ({
      id: kind,
      header: t(KIND_HEADER[kind]),
      items: all.filter((item) => item.kind === kind),
    })).filter((group) => group.items.length > 0);
  }, [searching, recent, member, trimmed, hits]);

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const optionId = (index: number) => `${baseId}-opt-${index}`;
  const current = Math.min(active, Math.max(flat.length - 1, 0));

  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView?.({ block: "nearest" });
    // optionId is derived from baseId, which never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flat]);

  function choose(item: SearchItem) {
    writeRecent(userId, schoolId, member, item);
    onClose();
    if (item.studentId) {
      const next = new URLSearchParams(location.search);
      next.set("panel", "student");
      next.set("student", item.studentId);
      navigate({ pathname: location.pathname, search: `?${next.toString()}` });
    } else if (item.href) {
      navigate(item.href);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flat.length) setActive((current + 1) % flat.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flat.length) setActive((current - 1 + flat.length) % flat.length);
    } else if (event.key === "Enter") {
      const item = flat[current];
      if (item && event.target === inputRef.current) {
        event.preventDefault();
        choose(item);
      }
    } else if (event.key === "Tab") {
      const nodes = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("input, button:not([disabled])") ?? []);
      if (!nodes.length) return;
      const first = nodes[0] as HTMLElement;
      const last = nodes[nodes.length - 1] as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  const titleId = `${baseId}-title`;
  const listId = `${baseId}-list`;
  let index = -1;

  return (
    <div className="search-bg" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="search-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="sr-only">
          {t("search.title")}
        </h2>
        <div className="search-field">
          <Search size={18} strokeWidth={1.8} aria-hidden />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? optionId(current) : undefined}
            aria-label={t("search.label.input")}
            placeholder={t("search.placeholder.input")}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          <button type="button" className="btn sm ghost" onClick={onClose}>
            {t("search.button.close")}
          </button>
        </div>
        <div id={listId} role="listbox" aria-label={t("search.label.results")} className="search-list">
          {groups.map((group) => (
            <div key={group.id} role="group" aria-labelledby={`${baseId}-g-${group.id}`} className="search-group">
              <div id={`${baseId}-g-${group.id}`} className="search-header">
                {group.header}
              </div>
              {group.items.map((item) => {
                index += 1;
                const here = index;
                return (
                  <div
                    key={item.key}
                    id={optionId(here)}
                    role="option"
                    aria-selected={here === current}
                    className={here === current ? "search-option active" : "search-option"}
                    onMouseMove={() => setActive(here)}
                    onClick={() => choose(item)}
                  >
                    <span className="search-title">{item.title}</span>
                    {item.subtitle ? <span className="search-sub">{item.subtitle}</span> : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="search-foot" role="status">
          {failed ? (
            <span className="search-error">{t("search.error.failed")}</span>
          ) : busy ? (
            <span>{t("search.hint.searching")}</span>
          ) : !searching && !recent.length ? (
            <span>{t("search.hint.start")}</span>
          ) : searching && !flat.length ? (
            <span>{t("search.hint.empty")}</span>
          ) : (
            <span>{t("search.hint.keys")}</span>
          )}
          {!searching && recent.length ? (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                clearRecent(userId, schoolId);
                setRecentTick((n) => n + 1);
                inputRef.current?.focus();
              }}
            >
              {t("search.button.clearRecent")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
