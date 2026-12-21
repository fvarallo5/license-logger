import type { StringKey } from "../l10n/t";
import { t } from "../l10n/t";
import { perms } from "../lib/perms";
import type { Membership, Role } from "../lib/types";

type Perms = ReturnType<typeof perms>;
export type PermFlag = { [K in keyof Perms]: Perms[K] extends boolean ? K : never }[keyof Perms];

/**
 * One desk page. Pages that share a `rail` show up as nest tabs.
 * `nest: false` keeps a detail or settings section on that rail without a tab.
 * `keepTitle` leaves the page's own heading (a student's name) in place.
 */
export type Page = {
  id: string;
  path: string;
  rail: string;
  railLabelKey: StringKey;
  titleKey: StringKey;
  /** Short header-tab label. Falls back to the page title. */
  tabLabelKey?: StringKey;
  /** `?tab=` value when several pages share a path. */
  tab?: string;
  foot: boolean;
  icon: string;
  roles: readonly Role[];
  needs?: PermFlag;
  dock: number | null;
  money: boolean;
  desktopOnly: boolean;
  /** Page title key when the signed-in role is instructor. */
  instructorVariant?: StringKey;
  nest?: boolean;
  keepTitle?: boolean;
};

const ALL: readonly Role[] = ["owner", "admin", "front_desk", "instructor"];
const DESK: readonly Role[] = ["owner", "admin", "front_desk"];
const ADMIN: readonly Role[] = ["owner", "admin"];

export const PAGES: readonly Page[] = [
  {
    id: "today",
    path: "/",
    rail: "today",
    railLabelKey: "shell.rail.today",
    titleKey: "shell.title.today",
    foot: false,
    icon: "LayoutDashboard",
    roles: ALL,
    dock: 1,
    money: false,
    desktopOnly: false,
  },
  {
    id: "attention",
    path: "/attention",
    rail: "attention",
    railLabelKey: "shell.rail.today",
    titleKey: "shell.title.attention",
    foot: false,
    icon: "LayoutDashboard",
    roles: ALL,
    dock: null,
    money: false,
    desktopOnly: false,
    nest: false,
  },
  {
    id: "schedule-calendar",
    path: "/schedule",
    rail: "schedule",
    railLabelKey: "shell.rail.schedule",
    titleKey: "shell.title.schedule",
    tabLabelKey: "shell.tab.calendar",
    tab: "calendar",
    foot: false,
    icon: "CalendarDays",
    roles: ALL,
    dock: 2,
    money: false,
    desktopOnly: false,
    instructorVariant: "shell.title.mySchedule",
  },
  {
    id: "schedule-requests",
    path: "/schedule",
    rail: "schedule",
    railLabelKey: "shell.rail.schedule",
    titleKey: "shell.title.requests",
    tabLabelKey: "shell.tab.requests",
    tab: "requests",
    foot: false,
    icon: "CalendarDays",
    roles: DESK,
    needs: "manageBoard",
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "schedule-availability",
    path: "/schedule",
    rail: "schedule",
    railLabelKey: "shell.rail.schedule",
    titleKey: "shell.title.availability",
    tabLabelKey: "shell.tab.availability",
    tab: "availability",
    foot: false,
    icon: "CalendarDays",
    roles: ALL,
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "students-enrolled",
    path: "/students",
    rail: "students",
    railLabelKey: "shell.rail.students",
    titleKey: "shell.title.students",
    tabLabelKey: "shell.tab.enrolled",
    tab: "enrolled",
    foot: false,
    icon: "Users",
    roles: ALL,
    dock: 3,
    money: false,
    desktopOnly: false,
    instructorVariant: "shell.title.myStudents",
  },
  {
    id: "students-requests",
    path: "/students",
    rail: "students",
    railLabelKey: "shell.rail.students",
    titleKey: "shell.title.joinRequests",
    tabLabelKey: "shell.tab.joinRequests",
    tab: "requests",
    foot: false,
    icon: "Users",
    roles: DESK,
    needs: "manageStudents",
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "students-former",
    path: "/students",
    rail: "students",
    railLabelKey: "shell.rail.students",
    titleKey: "shell.title.former",
    tabLabelKey: "shell.tab.former",
    tab: "former",
    foot: false,
    icon: "Users",
    roles: DESK,
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "student-detail",
    path: "/students/:id",
    rail: "students",
    railLabelKey: "shell.rail.students",
    titleKey: "shell.title.student",
    foot: false,
    icon: "Users",
    roles: ALL,
    dock: null,
    money: false,
    desktopOnly: false,
    nest: false,
    keepTitle: true,
  },
  {
    id: "sign-offs",
    path: "/sign-offs",
    rail: "sign-offs",
    railLabelKey: "shell.rail.signOffs",
    titleKey: "shell.title.signOffs",
    foot: false,
    icon: "ClipboardCheck",
    roles: ALL,
    needs: "reviewDrives",
    dock: 4,
    money: false,
    desktopOnly: false,
  },
  {
    id: "money-invoices",
    path: "/money/invoices",
    rail: "money",
    railLabelKey: "shell.rail.money",
    titleKey: "shell.title.invoices",
    tabLabelKey: "shell.tab.invoices",
    foot: false,
    icon: "Wallet",
    roles: DESK,
    needs: "viewBilling",
    dock: null,
    money: true,
    desktopOnly: false,
  },
  {
    id: "money-packages",
    path: "/money/packages",
    rail: "money",
    railLabelKey: "shell.rail.money",
    titleKey: "shell.title.packages",
    tabLabelKey: "shell.tab.packages",
    foot: false,
    icon: "Wallet",
    roles: DESK,
    needs: "viewBilling",
    dock: null,
    money: true,
    desktopOnly: false,
  },
  {
    id: "money-instructor-pay",
    path: "/money/instructor-pay",
    rail: "money",
    railLabelKey: "shell.rail.money",
    titleKey: "shell.title.instructorPay",
    tabLabelKey: "shell.tab.instructorPay",
    foot: false,
    icon: "Wallet",
    roles: DESK,
    needs: "viewBilling",
    dock: null,
    money: true,
    desktopOnly: true,
  },
  {
    id: "my-pay",
    path: "/my-pay",
    rail: "my-pay",
    railLabelKey: "shell.rail.myPay",
    titleKey: "shell.title.myPay",
    foot: false,
    icon: "HandCoins",
    roles: ["instructor"],
    dock: null,
    money: true,
    desktopOnly: false,
  },
  {
    id: "staff",
    path: "/school/staff",
    rail: "staff",
    railLabelKey: "shell.rail.staff",
    titleKey: "shell.title.staff",
    foot: false,
    icon: "UserCog",
    roles: DESK,
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "cars",
    path: "/school/fleet",
    rail: "cars",
    railLabelKey: "shell.rail.cars",
    titleKey: "shell.title.cars",
    tabLabelKey: "shell.tab.cars",
    tab: "cars",
    foot: false,
    icon: "Car",
    roles: DESK,
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "cars-lots",
    path: "/school/fleet",
    rail: "cars",
    railLabelKey: "shell.rail.cars",
    titleKey: "shell.title.cars",
    tabLabelKey: "shell.tab.lots",
    tab: "lots",
    foot: false,
    icon: "Car",
    roles: DESK,
    dock: null,
    money: false,
    desktopOnly: true,
  },
  {
    id: "settings",
    path: "/school/settings",
    rail: "settings",
    railLabelKey: "shell.rail.settings",
    titleKey: "shell.title.settings",
    foot: false,
    icon: "Settings",
    roles: ADMIN,
    needs: "manageSchool",
    dock: null,
    money: false,
    desktopOnly: false,
  },
  {
    id: "settings-integrations",
    path: "/school/settings/integrations",
    rail: "settings",
    railLabelKey: "shell.rail.settings",
    titleKey: "shell.title.integrations",
    foot: false,
    icon: "Settings",
    roles: ADMIN,
    needs: "manageSchool",
    dock: null,
    money: false,
    desktopOnly: true,
    nest: false,
  },
  {
    id: "help",
    path: "/help",
    rail: "help",
    railLabelKey: "shell.rail.help",
    titleKey: "shell.title.help",
    foot: true,
    icon: "CircleHelp",
    roles: ALL,
    dock: null,
    money: false,
    desktopOnly: false,
  },
];

/** Bookmarks from the old sidebar. `/portal` leaves the staff desk for the family page. */
export const REDIRECTS: readonly { from: string; to: string }[] = [
  { from: "/board", to: "/schedule" },
  { from: "/plan", to: "/schedule?tab=availability" },
  { from: "/drives", to: "/sign-offs" },
  { from: "/people", to: "/school/staff" },
  { from: "/pay", to: "/money/invoices" },
  { from: "/payouts", to: "/money/instructor-pay" },
  { from: "/packages", to: "/money/packages" },
  { from: "/fleet", to: "/school/fleet" },
  { from: "/settings", to: "/school/settings" },
  { from: "/quickbooks", to: "/school/settings/integrations" },
  { from: "/portal", to: "/family" },
];

/** Instructor phone dock order from UX plan §2. Desk roles use `page.dock`. */
const INSTRUCTOR_DOCK: Record<string, number> = {
  today: 1,
  "schedule-calendar": 2,
  "sign-offs": 3,
  "students-enrolled": 4,
};

export function dockSlot(page: Page, role: Role): number | null {
  if (role === "instructor") return INSTRUCTOR_DOCK[page.id] ?? null;
  return page.dock;
}

export function canOpen(page: Page, member: Membership): boolean {
  if (!page.roles.includes(member.role)) return false;
  if (!page.needs) return true;
  return perms(member)[page.needs] === true;
}

function pathMatches(pattern: string, pathname: string): boolean {
  const want = pattern.split("/").filter(Boolean);
  const got = pathname.split("/").filter(Boolean);
  if (want.length !== got.length) return false;
  return want.every((seg, i) => seg.startsWith(":") || seg === got[i]);
}

export function matchPage(pathname: string, search: string): Page | undefined {
  const hits = PAGES.filter((page) => pathMatches(page.path, pathname));
  if (!hits.length) return undefined;
  const tab = new URLSearchParams(search).get("tab") ?? "";
  if (tab) {
    const exact = hits.find((page) => page.tab === tab);
    if (exact) return exact;
  }
  return hits.find((page) => page.nest !== false) ?? hits[0];
}

export function pageTitleKey(page: Page, role: Role | undefined): StringKey {
  if (role === "instructor" && page.instructorVariant) return page.instructorVariant;
  return page.titleKey;
}

export function pageTitle(page: Page, role: Role | undefined): string {
  return t(pageTitleKey(page, role));
}

/** First tab of a cluster uses the bare path. Later tabs add `?tab=`. */
export function hrefFor(page: Page): string {
  if (!page.tab) return page.path;
  const siblings = PAGES.filter((item) => item.rail === page.rail && item.path === page.path && item.nest !== false);
  if (siblings[0]?.id === page.id) return page.path;
  return `${page.path}?tab=${page.tab}`;
}

export type RailEntry = {
  id: string;
  labelKey: StringKey;
  icon: string;
  to: string;
  foot: boolean;
  badge: "signoffs" | null;
};

export function railEntries(member: Membership): RailEntry[] {
  const seen = new Set<string>();
  const entries: RailEntry[] = [];
  for (const page of PAGES) {
    if (page.nest === false || !canOpen(page, member) || seen.has(page.rail)) continue;
    seen.add(page.rail);
    entries.push({
      id: page.rail,
      labelKey: page.railLabelKey,
      icon: page.icon,
      to: hrefFor(page),
      foot: page.foot,
      badge: page.rail === "sign-offs" ? "signoffs" : null,
    });
  }
  return entries;
}

export type DockEntry = {
  id: string;
  label: string;
  icon: string;
  to: string;
  badge: "signoffs" | null;
};

/** The four phone-dock items for this member, in dock order. The rest of the menu goes in the More sheet. */
export function dockEntries(member: Membership): DockEntry[] {
  return PAGES.flatMap((page) => {
    const slot = dockSlot(page, member.role);
    return slot !== null && canOpen(page, member) ? [{ page, slot }] : [];
  })
    .sort((a, b) => a.slot - b.slot)
    .slice(0, 4)
    .map(({ page }) => ({
      id: page.rail,
      label: pageTitle(page, member.role),
      icon: page.icon,
      to: hrefFor(page),
      badge: page.rail === "sign-offs" ? "signoffs" : null,
    }));
}

export type NestTab = {
  pageId: string;
  labelKey: StringKey;
  href: string;
};

export function nestTabs(member: Membership, railId: string): NestTab[] {
  const pages = PAGES.filter((page) => page.rail === railId && page.nest !== false && canOpen(page, member));
  if (pages.length < 2) return [];
  return pages.map((page) => ({
    pageId: page.id,
    labelKey: page.tabLabelKey ?? page.titleKey,
    href: hrefFor(page),
  }));
}

/** One route per path. The guard re-reads `?tab=` so a hidden tab still refuses. */
export function routePaths(): { path: string; page: Page }[] {
  const seen = new Set<string>();
  const routes: { path: string; page: Page }[] = [];
  for (const page of PAGES) {
    if (seen.has(page.path)) continue;
    seen.add(page.path);
    routes.push({ path: page.path, page });
  }
  return routes;
}
