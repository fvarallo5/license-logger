/**
 * Plain copy of src/shell/pages.ts for the screenshot walker.
 * src/test/screenshot-registry.test.ts fails if a page, href or role gate drifts.
 * Front desk matches demo mode: students access on, pay access off.
 */

export const SHOT_ROLES = ["owner", "admin", "front_desk", "instructor"];

export const SHOT_PAGES = [
  { id: "today", href: "/", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "attention", href: "/attention", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "schedule-calendar", href: "/schedule", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "schedule-requests", href: "/schedule?tab=requests", roles: ["owner", "admin", "front_desk"], needs: "manageBoard" },
  { id: "schedule-availability", href: "/schedule?tab=availability", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "students-enrolled", href: "/students", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "students-requests", href: "/students?tab=requests", roles: ["owner", "admin", "front_desk"], needs: "manageStudents" },
  { id: "students-former", href: "/students?tab=former", roles: ["owner", "admin", "front_desk"], needs: null },
  { id: "student-detail", href: "/students/s-1", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
  { id: "sign-offs", href: "/sign-offs", roles: ["owner", "admin", "front_desk", "instructor"], needs: "reviewDrives" },
  { id: "money-invoices", href: "/money/invoices", roles: ["owner", "admin", "front_desk"], needs: "viewBilling" },
  { id: "money-packages", href: "/money/packages", roles: ["owner", "admin", "front_desk"], needs: "viewBilling" },
  { id: "money-instructor-pay", href: "/money/instructor-pay", roles: ["owner", "admin", "front_desk"], needs: "viewBilling" },
  { id: "my-pay", href: "/my-pay", roles: ["instructor"], needs: null },
  { id: "staff", href: "/school/staff", roles: ["owner", "admin", "front_desk"], needs: null },
  { id: "cars", href: "/school/fleet", roles: ["owner", "admin", "front_desk"], needs: null },
  { id: "cars-lots", href: "/school/fleet?tab=lots", roles: ["owner", "admin", "front_desk"], needs: null },
  { id: "settings", href: "/school/settings", roles: ["owner", "admin"], needs: "manageSchool" },
  { id: "settings-integrations", href: "/school/settings/integrations", roles: ["owner", "admin"], needs: "manageSchool" },
  { id: "help", href: "/help", roles: ["owner", "admin", "front_desk", "instructor"], needs: null },
];

/** Demo front desk can open the desk, not money or settings. */
export function demoCanOpen(page, role) {
  if (!page.roles.includes(role)) return false;
  if (page.needs === "manageSchool" || page.needs === "viewBilling") return role === "owner" || role === "admin";
  if (page.needs === "manageStudents" || page.needs === "manageBoard") return role !== "instructor";
  return true;
}

export function shotsFor(role) {
  return SHOT_PAGES.filter((page) => demoCanOpen(page, role));
}
