import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { knownCodes } from "./labels";

const migrations = join(dirname(fileURLToPath(import.meta.url)), "../../../../supabase/migrations");

/** UX plan §7, plus codes the desk already shows. */
const UX_CODES = [
  "btw",
  "observation",
  "road_test",
  "other",
  "practice",
  "lesson",
  "blocked",
  "lot",
  "pickup",
  "booked",
  "in_lesson",
  "taught",
  "no_show",
  "cancelled",
  "pending",
  "accepted",
  "declined",
  "in_progress",
  "signed",
  "rejected",
  "voided",
  "draft",
  "open",
  "partially_paid",
  "paid",
  "void",
  "owner",
  "admin",
  "front_desk",
  "instructor",
  "on_device",
  "family_account",
  "student",
  "either",
];

function checkCodes(sql: string, column: "status" | "kind"): string[] {
  const found: string[] = [];
  const re = new RegExp(`check\\s*\\(\\s*${column}\\s+in\\s*\\(([^)]*)\\)`, "gi");
  for (const match of sql.matchAll(re)) {
    const body = match[1] ?? "";
    for (const code of body.matchAll(/'([^']+)'/g)) {
      if (code[1]) found.push(code[1]);
    }
  }
  return found;
}

describe("label coverage", () => {
  it("names every status and kind check value in the migrations", () => {
    const codes = knownCodes();
    const missing: string[] = [];
    for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql"))) {
      const sql = readFileSync(join(migrations, file), "utf8");
      for (const code of [...checkCodes(sql, "status"), ...checkCodes(sql, "kind")]) {
        if (!codes.has(code)) missing.push(`${file}: ${code}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("names every code in the UX plan", () => {
    const codes = knownCodes();
    expect(UX_CODES.filter((code) => !codes.has(code))).toEqual([]);
  });
});
