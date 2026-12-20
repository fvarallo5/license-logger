import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "./en.json";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..");

function rel(path: string): string {
  return path.startsWith(srcRoot + "/") ? path.slice(srcRoot.length + 1) : path;
}

const SMALL = new Set(["a", "an", "the", "and", "or", "&", "of", "to", "in", "on", "for", "with", "at", "by", "per"]);
const BRANDS = new Set(["LicenseLogger", "QuickBooks", "DMV", "PDF", "CSV", "BTW", "ACH", "OpenStreetMap", "CARTO", "API"]);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

function segments(key: string): string[] {
  return key.split(".");
}

function isTitleKey(key: string): boolean {
  if (key.startsWith("nav.") || key.startsWith("shell.rail.")) return true;
  return segments(key).some((part) => part === "title" || part === "header" || part === "tab" || part === "column" || part === "nav");
}

function isSentenceKey(key: string): boolean {
  return segments(key).some((part) => part === "button" || part === "label" || part === "hint" || part === "error");
}

/** Drop `{name}` placeholders and split into words that contain a letter. */
function words(value: string): string[] {
  return value
    .replace(/\{[^}]+\}/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{N}&]+$/gu, ""))
    .filter((word) => /[\p{L}]/u.test(word));
}

function brandOrAcronym(word: string): boolean {
  if (BRANDS.has(word)) return true;
  const parts = word.split("-");
  return parts.every((part) => BRANDS.has(part));
}

function titlePart(part: string): boolean {
  if (BRANDS.has(part)) return true;
  if (/^[A-Z0-9][a-z0-9''’]*$/.test(part)) return true;
  return false;
}

function isTitleCase(value: string): boolean {
  const list = words(value);
  if (!list.length) return true;
  return list.every((word, index) => {
    if (brandOrAcronym(word)) return true;
    const lower = word.toLowerCase();
    const small = SMALL.has(lower);
    const edge = index === 0 || index === list.length - 1;
    if (small && !edge) return word === lower;
    return word.split("-").every(titlePart);
  });
}

function isSentenceCase(value: string): boolean {
  const cleaned = value
    .replace(/\{[^}]+\}/g, "1")
    .replaceAll("QuickBooks Online", "QuickBooks")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return true;
  let sentenceStart = true;
  for (const token of cleaned.split(/\s+/)) {
    const endsSentence = /[.!?]["')\]]*$/.test(token);
    const word = token.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{N}&]+$/gu, "");
    if (!/[\p{L}]/u.test(word)) {
      if (/\d/.test(word)) sentenceStart = false;
      continue;
    }
    if (brandOrAcronym(word) || word === "I") {
      sentenceStart = endsSentence;
      continue;
    }
    const parts = word.split("-");
    const head = parts[0] ?? word;
    if (sentenceStart) {
      if (!/^[A-Z0-9]/.test(head) || /[A-Z]/.test(head.slice(1))) return false;
    } else if (/^[A-Z]/.test(head)) return false;
    for (const part of parts.slice(1)) {
      if (BRANDS.has(part)) continue;
      if (/^[A-Z]/.test(part)) return false;
    }
    sentenceStart = endsSentence;
  }
  return true;
}

function usedKeys(source: string): { literals: Set<string>; dynamic: string[] } {
  const literals = new Set<string>();
  const dynamic: string[] = [];
  for (const match of source.matchAll(/\bt\(\s*(["'`])([\s\S]*?)\1/g)) {
    const quote = match[1];
    const body = match[2] ?? "";
    if (quote === "`" && /\$\{/.test(body)) dynamic.push(body);
    else literals.add(body);
  }
  return { literals, dynamic };
}

describe("copy guards", () => {
  const keys = Object.keys(en);
  const sources = files(srcRoot).filter((path) => !path.endsWith("copy-guards.test.ts"));

  it("uses Title Case for titles, headers, tabs, menus, and columns", () => {
    const bad = keys.filter((key) => isTitleKey(key) && !isTitleCase(en[key as keyof typeof en]));
    expect(bad.map((key) => `${key} = ${en[key as keyof typeof en]}`)).toEqual([]);
  });

  it("uses sentence case for buttons, labels, hints, and errors", () => {
    const bad = keys.filter((key) => isSentenceKey(key) && !isSentenceCase(en[key as keyof typeof en]));
    expect(bad.map((key) => `${key} = ${en[key as keyof typeof en]}`)).toEqual([]);
  });

  it("resolves every key used in code and uses every key in en.json", () => {
    const known = new Set(keys);
    const seen = new Set<string>();
    const missing: string[] = [];
    const dynamic: string[] = [];
    for (const path of sources) {
      const text = readFileSync(path, "utf8");
      const found = usedKeys(text);
      dynamic.push(...found.dynamic.map((body) => `${rel(path)}: ${body}`));
      for (const key of found.literals) {
        if (!known.has(key)) missing.push(`${rel(path)}: ${key}`);
        else seen.add(key);
      }
      for (const match of text.matchAll(/["']([a-zA-Z][^"'\n]*\.[^"'\n]+)["']/g)) {
        const key = match[1] ?? "";
        if (known.has(key)) seen.add(key);
      }
    }
    const unused = keys.filter((key) => !seen.has(key));
    expect({ missing, dynamic, unused }).toEqual({ missing: [], dynamic: [], unused: [] });
  });

  it("keeps docs, phases, and function names out of user-facing copy", () => {
    const banned = /docs\/|\.md\b|PHASE\d|reassign_lesson|export-report|qbo-connect|PGRST|schema cache|\bRPC\b/i;
    const bad = keys.filter((key) => banned.test(en[key as keyof typeof en]));
    expect(bad).toEqual([]);
  });

  it("keeps the message catalog beside the translator", () => {
    expect(readFileSync(join(here, "en.json"), "utf8").length).toBeGreaterThan(10);
    expect(readFileSync(join(here, "index.ts"), "utf8")).toMatch(/export function t\(/);
    expect(readFileSync(join(here, "index.ts"), "utf8")).toMatch(/export function useT\(/);
  });
});
