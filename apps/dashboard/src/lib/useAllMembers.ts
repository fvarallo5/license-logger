import { useEffect, useState } from "react";
import { friendly, membersPage } from "./api";
import { supabase } from "./supabase";
import type { Member, Role } from "./types";
import { useSchool } from "../session";

/** Stop a runaway page loop. 200 pages is 5,000 staff, past any real school. */
const MAX_PAGES = 200;

/** Every staff row, walking `membersPage` until the cursor ends. Fixes the 25-row dropdown cap. */
export async function fetchAllMembers(schoolId: string, role?: Role): Promise<Member[]> {
  const all: Member[] = [];
  let page = 0;
  for (let i = 0; i < MAX_PAGES; i++) {
    const result = await membersPage(supabase, schoolId, page, role);
    all.push(...result.rows);
    if (result.next == null) return all;
    page = result.next;
  }
  return all;
}

export function useAllMembers(role?: Role): { members: Member[]; loading: boolean; error: string | null } {
  const schoolId = useSchool().school_id;
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    fetchAllMembers(schoolId, role)
      .then((rows) => {
        if (!live) return;
        setMembers(rows);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setMembers([]);
        setError(friendly(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [schoolId, role]);

  return { members, loading, error };
}
