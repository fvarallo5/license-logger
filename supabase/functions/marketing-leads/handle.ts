import { serviceClient } from "../_shared/clients.ts";
import { type Email, escapeHtml, sendEmail } from "../_shared/email.ts";
import { asEmail, readJsonLimited } from "../_shared/validate.ts";
import { clientIp, hashIp, honeypotFilled, type LeadInsert, parseLead, stripControls } from "./lead.ts";
import { originAllowedAnywhere, originAllowedForSite, siteById, type SiteConfig } from "./sites.ts";

const BODY_LIMIT = 8 * 1024;
const RATE_LIMIT = 5;
const RATE_WINDOW = "00:10:00";

export type MarketingDeps = {
  hashIp?: (ip: string) => Promise<string>;
  rateLimited?: (ipHash: string, site: string) => Promise<boolean>;
  insertLead?: (row: LeadInsert) => Promise<string>;
  markNotified?: (id: string) => Promise<void>;
  send?: (mail: Email, idempotencyKey: string) => Promise<{ ok: boolean; error?: string }>;
  /** Set to skip the env lookup. Null means the alert is not configured. */
  notifyTo?: string | null;
};

function logFail(event: string): void {
  console.error(`marketing-leads: ${event}`);
}

function json(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers.Vary = "Origin";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function forbidden(): Response {
  return json({ ok: false, error: "forbidden_origin" }, 403, null);
}

function preflight(origin: string): Response {
  return new Response("ok", {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": origin,
      Vary: "Origin",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

async function defaultHash(ip: string): Promise<string> {
  const salt = Deno.env.get("MARKETING_LEADS_IP_SALT")?.trim() ?? "";
  if (!salt) throw new Error("salt missing");
  const material = ip.trim() ? ip.trim() : "missing";
  return await hashIp(material, salt);
}

async function defaultRateLimited(ipHash: string, site: string): Promise<boolean> {
  const { data, error } = await serviceClient().rpc("marketing_lead_rate_check", {
    p_ip_hash: ipHash,
    p_site: site,
    p_limit: RATE_LIMIT,
    p_window: RATE_WINDOW,
  });
  if (error || typeof data !== "boolean") throw new Error("rate check failed");
  return data;
}

async function defaultInsert(row: LeadInsert): Promise<string> {
  const { data, error } = await serviceClient().from("marketing_leads").insert(row).select("id").single();
  const id = data && typeof data === "object" && "id" in data ? (data as { id: unknown }).id : null;
  if (error || typeof id !== "string") throw new Error("save failed");
  return id;
}

async function defaultMark(id: string): Promise<void> {
  const { error } = await serviceClient()
    .from("marketing_leads")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error("stamp failed");
}

function subjectFor(site: SiteConfig, kind: string): string {
  if (kind === "school_demo") return `New ${site.label} school demo request`;
  if (kind === "student_waitlist") return `New ${site.label} student waitlist sign-up`;
  return `New ${site.label} request`;
}

function mailFor(site: SiteConfig, lead: LeadInsert, to: string): Email {
  const lines: [string, string][] = [
    ["Site", lead.site],
    ["Kind", lead.kind],
    ["Reply to", lead.email],
    ["Email", lead.email],
  ];
  if (lead.name) lines.push(["Name", lead.name]);
  if (lead.organization) lines.push(["Organization", lead.organization]);
  if (lead.region) lines.push(["Region", lead.region]);
  if (lead.phone) lines.push(["Phone", lead.phone]);
  if (lead.notes) lines.push(["Notes", lead.notes]);
  if (lead.source_url) lines.push(["Page", lead.source_url]);
  if (Object.keys(lead.details).length > 0) lines.push(["Details", JSON.stringify(lead.details)]);
  return {
    to,
    subject: subjectFor(site, lead.kind),
    text: lines.map(([label, value]) => `${label}: ${value}`).join("\n"),
    html: lines.map(([label, value]) => `<p><strong>${escapeHtml(label)}</strong> ${escapeHtml(value)}</p>`).join(""),
  };
}

function notifyTo(): string | null {
  const to = asEmail(Deno.env.get("MARKETING_LEADS_NOTIFY_TO") ?? "");
  const key = Deno.env.get("RESEND_API_KEY")?.trim();
  const from = Deno.env.get("EMAIL_FROM")?.trim();
  if (!to || !key || !from) return null;
  return to;
}

export async function handleMarketingLead(req: Request, deps: MarketingDeps = {}): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  const allowedSomewhere = originAllowedAnywhere(origin);

  if (req.method === "OPTIONS") {
    if (!allowedSomewhere) return forbidden();
    return preflight(origin);
  }

  if (req.method !== "POST") {
    if (!allowedSomewhere) return forbidden();
    return json({ ok: false, error: "method_not_allowed" }, 405, origin);
  }

  if (!allowedSomewhere) return forbidden();

  const parsed = await readJsonLimited(req, BODY_LIMIT);
  if (!parsed.ok) {
    if (parsed.response.status === 413) return json({ ok: false, error: "too_large" }, 413, origin);
    return json({ ok: false, error: "invalid" }, 400, origin);
  }

  if (!parsed.body || typeof parsed.body !== "object" || Array.isArray(parsed.body)) {
    return json({ ok: false, error: "invalid" }, 400, origin);
  }
  const body = parsed.body as Record<string, unknown>;
  const siteId = typeof body.site === "string" ? stripControls(body.site) : "";
  const site = siteById(siteId);
  if (!site) return json({ ok: false, error: "invalid", fields: ["site"] }, 400, origin);
  if (!originAllowedForSite(origin, site)) return forbidden();

  const reflect = origin;
  try {
    const hash = deps.hashIp ?? defaultHash;
    const limit = deps.rateLimited ?? defaultRateLimited;
    const ipHash = await hash(clientIp(req));
    if (await limit(ipHash, site.id)) {
      return json({ ok: false, error: "rate_limited" }, 429, reflect);
    }
  } catch {
    logFail("rate check failed");
    return json({ ok: false, error: "server_error" }, 500, reflect);
  }

  if (honeypotFilled(body.company_website)) return json({ ok: true }, 200, reflect);

  const lead = parseLead(body, site);
  if (!lead.ok) return json({ ok: false, error: "invalid", fields: lead.fields }, 400, reflect);

  let id: string;
  try {
    const insert = deps.insertLead ?? defaultInsert;
    id = await insert(lead.lead);
  } catch {
    logFail("save failed");
    return json({ ok: false, error: "server_error" }, 500, reflect);
  }

  const to = deps.notifyTo === undefined ? notifyTo() : asEmail(deps.notifyTo ?? "");
  if (!to) {
    logFail("notify skipped");
    return json({ ok: true }, 200, reflect);
  }

  try {
    const send = deps.send ?? sendEmail;
    const result = await send(mailFor(site, lead.lead, to), id);
    if (!result.ok) {
      logFail("notify failed");
      return json({ ok: true }, 200, reflect);
    }
  } catch {
    logFail("notify failed");
    return json({ ok: true }, 200, reflect);
  }

  try {
    const mark = deps.markNotified ?? defaultMark;
    await mark(id);
  } catch {
    logFail("notify stamp failed");
  }
  return json({ ok: true }, 200, reflect);
}
