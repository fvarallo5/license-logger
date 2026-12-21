import { createContext, useContext } from "react";
import type { FamilyStudent } from "../lib/types";

/** The student the family page is showing right now. */
export type FamilyStudentView = {
  student: FamilyStudent;
  /** First name for copy like "How close Riley is". */
  name: string;
  /** School time zone (UTC when the student has no school). */
  zone: string;
  /** This person may sign practice drives for the student. */
  canSign: boolean;
  /** The person is the student (not a parent). */
  self: boolean;
};

export const FamilyStudentCtx = createContext<FamilyStudentView | null>(null);

export function useFamilyStudent(): FamilyStudentView {
  const value = useContext(FamilyStudentCtx);
  if (!value) throw new Error("Family page rendered outside FamilyApp");
  return value;
}
