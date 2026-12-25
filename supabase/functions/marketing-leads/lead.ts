import { asEmail } from "../_shared/validate.ts";
import { type SiteConfig } from "./sites.ts";

/** US state and DC codes from the product state list (states.json / state_rule_sets). */
const STATE_CODES = new Set(
  "AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY"
    .split(" "),
);

const DETAILS_MAX_BYTES = 1024;

export type LeadInsert = {
  site: string;
  kind: string;
  email: string;
  name: string | null;
  organization: string | null;
  region: string | null;
  phone: string | null;
  notes: string | null;
  details: Record<string, unknown>;
  source_url: string | null;
};

export type LeadResult = { ok: true; lead: LeadInsert } | { ok: false; fields: string[] };

export function stripControls(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) continue;
    out += ch;
  }
  return out.trim();
}

function text(value: unknown, max: number): { empty: boolean; value: string | null; tooLong: boolean } {
  if (value == null) return { empty: true, value: null, tooLong: false };
  if (typeof value !== "string") return { empty: false, value: null, tooLong: true };
  const cleaned = stripControls(value);
  if (!cleaned) return { empty: true, value: null, tooLong: false };
  if (cleaned.length > max) return { empty: false, value: null, tooLong: true };
  return { empty: false, value: cleaned, tooLong: false };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Root object is depth 1. A value object is depth 2. Anything deeper, or an array, is rejected. */
function depthOk(value: unknown, depth: number): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!isPlainObject(value) || depth > 2) return false;
  return Object.values(value).every((inner) => depthOk(inner, depth + 1));
}

function detailsOf(value: unknown, fields: string[]): Record<string, unknown> {
  if (value == null) return {};
  if (!isPlainObject(value)) {
    fields.push("details");
    return {};
  }
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  if (encoded.byteLength > DETAILS_MAX_BYTES || !depthOk(value, 1)) {
    fields.push("details");
    return {};
  }
  if ("instructor_count" in value) {
    const count = value.instructor_count;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 500) {
      fields.push("instructor_count");
    }
  }
  return value;
}

function sourceUrl(value: unknown, fields: string[]): string | null {
  const parsed = text(value, 500);
  if (parsed.empty) return null;
  if (parsed.tooLong || parsed.value === null) {
    fields.push("source_url");
    return null;
  }
  try {
    const url = new URL(parsed.value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      fields.push("source_url");
      return null;
    }
  } catch {
    fields.push("source_url");
    return null;
  }
  return parsed.value;
}

/** Non-empty honeypot. People never see this field; a filled value is dropped quietly. */
export function honeypotFilled(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return stripControls(value).length > 0;
  return true;
}

export function parseLead(body: Record<string, unknown>, site: SiteConfig): LeadResult {
  const fields: string[] = [];
  const kind = typeof body.kind === "string" ? stripControls(body.kind) : "";
  if (!site.kinds.includes(kind)) fields.push("kind");

  const email = asEmail(typeof body.email === "string" ? stripControls(body.email) : body.email);
  if (!email) fields.push("email");

  const name = text(body.name, 200);
  const organization = text(body.organization, 200);
  const regionRaw = text(body.region, 200);
  const phone = text(body.phone, 200);
  const notes = text(body.notes, 2000);

  if (name.tooLong) fields.push("name");
  if (organization.tooLong) fields.push("organization");
  if (phone.tooLong) fields.push("phone");
  if (notes.tooLong) fields.push("notes");

  let region: string | null = null;
  if (regionRaw.tooLong) fields.push("region");
  else if (regionRaw.value) {
    region = regionRaw.value.toUpperCase();
    if (!STATE_CODES.has(region)) fields.push("region");
  }

  if (kind === "school_demo") {
    if (name.empty) fields.push("name");
    if (organization.empty) fields.push("organization");
    if (!region) fields.push("region");
  }

  const details = detailsOf(body.details, fields);
  const source = sourceUrl(body.source_url, fields);

  const unique = [...new Set(fields)].sort();
  if (unique.length > 0 || !email) return { ok: false, fields: unique };

  return {
    ok: true,
    lead: {
      site: site.id,
      kind,
      email,
      name: name.value,
      organization: organization.value,
      region,
      phone: phone.value,
      notes: notes.value,
      details,
      source_url: source,
    },
  };
}

export async function hashIp(ip: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}\n${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** cf-connecting-ip, otherwise the first x-forwarded-for hop. Never log the result. */
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim() ?? "";
  if (cf) return cf;
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const hop = forwarded.split(",")[0]?.trim() ?? "";
  return hop;
}
