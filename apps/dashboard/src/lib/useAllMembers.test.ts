import { describe, expect, it, vi } from "vitest";
import type { Member } from "./types";

vi.mock("./supabase", () => ({ supabase: {} }));

const membersPage = vi.fn();

vi.mock("./api", () => ({
  membersPage: (...args: unknown[]) => membersPage(...args),
  friendly: (e: unknown) => (e instanceof Error ? e.message : "Something went wrong."),
}));

function member(n: number): Member {
  return {
    school_id: "s1",
    user_id: `u-${n}`,
    role: "instructor",
    license_expires: null,
    hourly_rate_cents: null,
    color: null,
  };
}

describe("fetchAllMembers", () => {
  it("walks every page instead of stopping at 25", async () => {
    membersPage.mockImplementation(async (_sb: unknown, _school: string, page: number) => {
      if (page === 0) return { rows: Array.from({ length: 25 }, (_, i) => member(i)), next: 1 };
      if (page === 1) return { rows: [member(25), member(26)], next: null };
      throw new Error(`unexpected page ${page}`);
    });
    const { fetchAllMembers } = await import("./useAllMembers");
    const rows = await fetchAllMembers("s1");
    expect(rows).toHaveLength(27);
    expect(membersPage).toHaveBeenCalledTimes(2);
    expect(rows[26]?.user_id).toBe("u-26");
  });
});
