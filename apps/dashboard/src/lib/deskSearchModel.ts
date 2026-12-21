import { t } from "../l10n/t";
import { roleLabel } from "./format";
import type { DeskHit } from "./api";
import type { Membership, Role } from "./types";
import { PAGES, canOpen, hrefFor, pageTitle, type Page } from "../shell/pages";

export type SearchKind = "page" | "student" | "staff" | "car";

export type SearchItem = {
  /** Stable across sessions: `page:<id>` or `<kind>:<uuid>`. */
  key: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  /** Pages and staff and cars navigate here. Students open the side panel instead. */
  href: string | null;
  studentId: string | null;
};

const MAX_RECENT = 6;

function isRole(value: string): value is Role {
  return value in roleLabel;
}

function norm(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
}

function pageItem(page: Page, member: Membership): SearchItem {
  const title = page.tabLabelKey ? t(page.tabLabelKey) : pageTitle(page, member.role);
  const rail = t(page.railLabelKey);
  return {
    key: `page:${page.id}`,
    kind: "page",
    title,
    subtitle: rail === title ? "" : rail,
    href: hrefFor(page),
    studentId: null,
  };
}

/** Pages the signed-in member can open. The registry decides, so a front desk without pay access never sees Money. */
export function openablePages(member: Membership): SearchItem[] {
  const seen = new Set<string>();
  const items: SearchItem[] = [];
  for (const page of PAGES) {
    if (page.path.includes(":") || !canOpen(page, member)) continue;
    const item = pageItem(page, member);
    if (!item.href || seen.has(item.href)) continue;
    seen.add(item.href);
    items.push(item);
  }
  return items;
}

export function matchPages(member: Membership, query: string): SearchItem[] {
  const q = norm(query.trim());
  if (!q) return [];
  return openablePages(member).filter((item) => norm(`${item.title} ${item.subtitle}`).includes(q));
}

function pageHref(id: string, member: Membership): string | null {
  const page = PAGES.find((p) => p.id === id);
  return page && canOpen(page, member) ? hrefFor(page) : null;
}

/** Turn database hits into rows. Staff and cars only show when this role may open those pages. */
export function hitItems(hits: DeskHit[], member: Membership): SearchItem[] {
  const staffHref = pageHref("staff", member);
  const carsHref = pageHref("cars", member);
  const items: SearchItem[] = [];
  for (const hit of hits) {
    if (hit.kind === "student") {
      items.push({ key: `student:${hit.id}`, kind: "student", title: hit.title, subtitle: hit.subtitle, href: null, studentId: hit.id });
    } else if (hit.kind === "staff" && staffHref) {
      items.push({
        key: `staff:${hit.id}`,
        kind: "staff",
        title: hit.title,
        subtitle: isRole(hit.subtitle) ? roleLabel[hit.subtitle] : "",
        href: staffHref,
        studentId: null,
      });
    } else if (hit.kind === "car" && carsHref) {
      items.push({ key: `car:${hit.id}`, kind: "car", title: hit.title, subtitle: hit.subtitle, href: carsHref, studentId: null });
    }
  }
  return items;
}

export function recentKey(userId: string, schoolId: string): string {
  return `ll-search-recent:${userId}:${schoolId}`;
}

type Stored = { key: string; kind: SearchKind; title: string; subtitle: string; studentId: string | null; href: string | null };

function isStored(value: unknown): value is Stored {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.key === "string" && typeof row.kind === "string" && typeof row.title === "string" && typeof row.subtitle === "string";
}

/** Recents are re-checked against today's role, so a stale Money page or staff row never comes back. */
export function readRecent(userId: string, schoolId: string, member: Membership): SearchItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(localStorage.getItem(recentKey(userId, schoolId)) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const items: SearchItem[] = [];
  for (const row of raw) {
    if (!isStored(row)) continue;
    if (row.kind === "page") {
      const page = PAGES.find((p) => `page:${p.id}` === row.key);
      if (page && canOpen(page, member) && !page.path.includes(":")) items.push(pageItem(page, member));
    } else if (row.kind === "student" && row.studentId) {
      items.push({ key: row.key, kind: "student", title: row.title, subtitle: row.subtitle, href: null, studentId: row.studentId });
    } else if (row.kind === "staff" || row.kind === "car") {
      const href = pageHref(row.kind === "staff" ? "staff" : "cars", member);
      if (href) items.push({ key: row.key, kind: row.kind, title: row.title, subtitle: row.subtitle, href, studentId: null });
    }
  }
  return items.slice(0, MAX_RECENT);
}

export function writeRecent(userId: string, schoolId: string, member: Membership, item: SearchItem): void {
  const next = [item, ...readRecent(userId, schoolId, member).filter((row) => row.key !== item.key)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(recentKey(userId, schoolId), JSON.stringify(next));
  } catch {
    // Storage full or blocked: recents are a convenience only.
  }
}

export function clearRecent(userId: string, schoolId: string): void {
  try {
    localStorage.removeItem(recentKey(userId, schoolId));
  } catch {
    // Nothing to clear.
  }
}
