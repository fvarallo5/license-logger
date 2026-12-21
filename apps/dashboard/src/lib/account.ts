import type { AccountContext } from "./types";

/** Where a signed-in person lands. */
export type Landing = "desk" | "family" | "choose";

/** True when the person can open the family page (linked to a student, or a student themself). */
export function hasFamilyView(ctx: AccountContext | null): boolean {
  if (!ctx) return false;
  return ctx.family.length > 0 || ctx.student !== null;
}

/**
 * Staff with a school go to the desk (even if they are also a parent).
 * Family or a student with no school role go to `/family`.
 * Everyone else picks: set up a school, or enter a family invite code.
 */
export function landingFor(ctx: AccountContext | null, hasSchool: boolean): Landing {
  if (hasSchool) return "desk";
  if (hasFamilyView(ctx)) return "family";
  return "choose";
}

/** Students the family page lists: linked students first, then the person's own profile. */
export function familyStudentIds(ctx: AccountContext | null): string[] {
  if (!ctx) return [];
  const ids = ctx.family.map((link) => link.student_id);
  if (ctx.student && !ids.includes(ctx.student)) ids.push(ctx.student);
  return ids;
}

/** Whether this person may sign practice drives for one student from their own account. */
export function canSignFor(ctx: AccountContext | null, studentId: string): boolean {
  return ctx?.family.some((link) => link.student_id === studentId && link.can_sign) ?? false;
}
