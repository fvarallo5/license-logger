import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Email } from "../_shared/email.ts";
import { handleMarketingLead, type MarketingDeps } from "./handle.ts";
import { type LeadInsert } from "./lead.ts";

const ORIGIN = "http://localhost:4173";
const IP_HASH = "a".repeat(64);

function schoolBody(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    site: "licenselogger",
    kind: "school_demo",
    email: "owner@example.com",
    name: "Jordan Lee",
    organization: "Lee Driving School",
    region: "TX",
    phone: "555-0100",
    details: { instructor_count: 4 },
    notes: "",
    source_url: "https://licenselogger.com/",
    company_website: "",
    ...extra,
  };
}

function post(body: unknown, origin: string | null = ORIGIN, method = "POST"): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin) headers.set("origin", origin);
  const hasBody = method !== "GET" && method !== "OPTIONS";
  return new Request("https://example.test/marketing-leads", {
    method,
    headers,
    body: hasBody ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

function deps(capture: {
  inserted: LeadInsert[];
  sent: { mail: Email; key: string }[];
  marked: string[];
  limited?: boolean;
  sendResult?: { ok: boolean; error?: string };
  sendThrows?: boolean;
  notifyTo?: string | null;
}): MarketingDeps {
  return {
    hashIp: () => Promise.resolve(IP_HASH),
    rateLimited: () => Promise.resolve(capture.limited === true),
    insertLead: (row) => {
      capture.inserted.push(row);
      return Promise.resolve("lead-1");
    },
    markNotified: (id) => {
      capture.marked.push(id);
      return Promise.resolve();
    },
    send: (mail, key) => {
      if (capture.sendThrows) return Promise.reject(new Error("network down"));
      capture.sent.push({ mail, key });
      return Promise.resolve(capture.sendResult ?? { ok: true });
    },
    notifyTo: capture.notifyTo === undefined ? "frank@example.com" : capture.notifyTo,
  };
}

Deno.test("a school demo is saved and one email is sent", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(
    post(schoolBody({ name: "Jordan <script>", region: "tx", notes: "hello\u0000there" })),
    deps(capture),
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true });
  assertEquals(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert(res.headers.get("access-control-allow-origin") !== "*");
  assertEquals(capture.inserted.length, 1);
  assertEquals(capture.inserted[0].email, "owner@example.com");
  assertEquals(capture.inserted[0].name, "Jordan <script>");
  assertEquals(capture.inserted[0].region, "TX");
  assertEquals(capture.inserted[0].organization, "Lee Driving School");
  assertEquals(capture.inserted[0].notes, "hellothere");
  assertEquals(capture.inserted[0].details, { instructor_count: 4 });
  assertEquals(capture.sent.length, 1);
  assertEquals(capture.sent[0].key, "lead-1");
  assertEquals(capture.sent[0].mail.to, "frank@example.com");
  assertEquals(capture.sent[0].mail.subject, "New LicenseLogger school demo request");
  assert(capture.sent[0].mail.html.includes("Jordan &lt;script&gt;"));
  assert(!capture.sent[0].mail.html.includes("Jordan <script>"));
  assert(capture.sent[0].mail.html.includes("owner@example.com"));
  assert(capture.sent[0].mail.text.includes("Reply to: owner@example.com"));
  assertEquals(capture.marked, ["lead-1"]);
});

Deno.test("a student waitlist with only an email is saved", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(
    post({ site: "licenselogger", kind: "student_waitlist", email: "student@example.com" }),
    deps(capture),
  );
  assertEquals(res.status, 200);
  assertEquals(capture.inserted.length, 1);
  assertEquals(capture.inserted[0].kind, "student_waitlist");
  assertEquals(capture.inserted[0].email, "student@example.com");
  assertEquals(capture.inserted[0].name, null);
  assertEquals(capture.inserted[0].details, {});
  assertEquals(capture.sent[0].mail.subject, "New LicenseLogger student waitlist sign-up");
});

Deno.test("a missing required field is a 400 naming the field", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(post(schoolBody({ organization: "  " })), deps(capture));
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { ok: false, error: "invalid", fields: ["organization"] });
  assertEquals(capture.inserted.length, 0);
  assertEquals(capture.sent.length, 0);
});

Deno.test("a bad email is a 400", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(post(schoolBody({ email: "not-an-email" })), deps(capture));
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.ok, false);
  assertEquals(body.error, "invalid");
  assert(body.fields.includes("email"));
  assertEquals(capture.inserted.length, 0);
});

Deno.test("an unknown site or kind is a 400", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const site = await handleMarketingLead(post(schoolBody({ site: "other" })), deps(capture));
  assertEquals(site.status, 400);
  assertEquals(await site.json(), { ok: false, error: "invalid", fields: ["site"] });
  const kind = await handleMarketingLead(post(schoolBody({ kind: "newsletter" })), deps(capture));
  assertEquals(kind.status, 400);
  assertEquals(await kind.json(), { ok: false, error: "invalid", fields: ["kind"] });
  assertEquals(capture.inserted.length, 0);
});

Deno.test("a disallowed or missing origin is 403 with no CORS header", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const denied = await handleMarketingLead(post(schoolBody(), "https://evil.example"), deps(capture));
  assertEquals(denied.status, 403);
  assertEquals(await denied.json(), { ok: false, error: "forbidden_origin" });
  assertEquals(denied.headers.get("access-control-allow-origin"), null);
  const missing = await handleMarketingLead(post(schoolBody(), null), deps(capture));
  assertEquals(missing.status, 403);
  assertEquals(missing.headers.get("access-control-allow-origin"), null);
  assertEquals(capture.inserted.length, 0);
  assertEquals(capture.sent.length, 0);
});

Deno.test("an allowed origin is reflected and a star never is", async () => {
  const previous = Deno.env.get("MARKETING_LEADS_EXTRA_ORIGINS");
  Deno.env.set("MARKETING_LEADS_EXTRA_ORIGINS", "https://preview.example, *");
  try {
    const capture = {
      inserted: [] as LeadInsert[],
      sent: [] as { mail: Email; key: string }[],
      marked: [] as string[],
    };
    const res = await handleMarketingLead(post(schoolBody(), "https://preview.example"), deps(capture));
    assertEquals(res.status, 200);
    assertEquals(res.headers.get("access-control-allow-origin"), "https://preview.example");
    assert(![...res.headers.values()].includes("*"));
    const star = await handleMarketingLead(post(schoolBody(), "https://blocked.example"), deps(capture));
    assertEquals(star.status, 403);
    assertEquals(star.headers.get("access-control-allow-origin"), null);
  } finally {
    if (previous === undefined) Deno.env.delete("MARKETING_LEADS_EXTRA_ORIGINS");
    else Deno.env.set("MARKETING_LEADS_EXTRA_ORIGINS", previous);
  }
});

Deno.test("preflight from an allowed origin is ok", async () => {
  const res = await handleMarketingLead(post(null, ORIGIN, "OPTIONS"));
  assertEquals(res.status, 200);
  assertEquals(await res.text(), "ok");
  assertEquals(res.headers.get("access-control-allow-origin"), ORIGIN);
  assertEquals(res.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  assert(res.headers.get("access-control-allow-origin") !== "*");
  const denied = await handleMarketingLead(post(null, "https://evil.example", "OPTIONS"));
  assertEquals(denied.status, 403);
  assertEquals(denied.headers.get("access-control-allow-origin"), null);
});

Deno.test("a filled honeypot returns success and saves nothing", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(post(schoolBody({ company_website: "https://spam.test" })), deps(capture));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true });
  assertEquals(capture.inserted.length, 0);
  assertEquals(capture.sent.length, 0);
});

Deno.test("over the rate limit is a 429 and nothing is saved", async () => {
  const capture = {
    inserted: [] as LeadInsert[],
    sent: [] as { mail: Email; key: string }[],
    marked: [] as string[],
    limited: true,
  };
  const res = await handleMarketingLead(post(schoolBody()), deps(capture));
  assertEquals(res.status, 429);
  assertEquals(await res.json(), { ok: false, error: "rate_limited" });
  assertEquals(capture.inserted.length, 0);
  assertEquals(capture.sent.length, 0);
});

Deno.test("an oversized body is a 413", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const res = await handleMarketingLead(post("x".repeat(9000), ORIGIN), deps(capture));
  assertEquals(res.status, 413);
  assertEquals(await res.json(), { ok: false, error: "too_large" });
  assertEquals(capture.inserted.length, 0);
});

Deno.test("a Resend failure keeps the lead and still returns 200", async () => {
  const capture = {
    inserted: [] as LeadInsert[],
    sent: [] as { mail: Email; key: string }[],
    marked: [] as string[],
    sendResult: { ok: false, error: "Resend 500" },
  };
  const res = await handleMarketingLead(post(schoolBody()), deps(capture));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true });
  assertEquals(capture.inserted.length, 1);
  assertEquals(capture.sent.length, 1);
  assertEquals(capture.marked.length, 0);
});

Deno.test("a thrown sender keeps the lead and still returns 200", async () => {
  const capture = {
    inserted: [] as LeadInsert[],
    sent: [] as { mail: Email; key: string }[],
    marked: [] as string[],
    sendThrows: true,
  };
  const res = await handleMarketingLead(post(schoolBody()), deps(capture));
  assertEquals(res.status, 200);
  assertEquals(capture.inserted.length, 1);
  assertEquals(capture.marked.length, 0);
});

Deno.test("a missing notify setup keeps the lead and sends nothing", async () => {
  const capture = {
    inserted: [] as LeadInsert[],
    sent: [] as { mail: Email; key: string }[],
    marked: [] as string[],
    notifyTo: null,
  };
  const res = await handleMarketingLead(post(schoolBody()), deps(capture));
  assertEquals(res.status, 200);
  assertEquals(capture.inserted.length, 1);
  assertEquals(capture.sent.length, 0);
  assertEquals(capture.marked.length, 0);
});

Deno.test("bad details and a non-http page are rejected", async () => {
  const capture = { inserted: [] as LeadInsert[], sent: [] as { mail: Email; key: string }[], marked: [] as string[] };
  const deep = await handleMarketingLead(
    post(schoolBody({ details: { a: { b: { c: 1 } } } })),
    deps(capture),
  );
  assertEquals(deep.status, 400);
  assert((await deep.json()).fields.includes("details"));
  const count = await handleMarketingLead(
    post(schoolBody({ details: { instructor_count: 501 } })),
    deps(capture),
  );
  assertEquals(count.status, 400);
  assert((await count.json()).fields.includes("instructor_count"));
  const page = await handleMarketingLead(post(schoolBody({ source_url: "javascript:alert(1)" })), deps(capture));
  assertEquals(page.status, 400);
  assert((await page.json()).fields.includes("source_url"));
  assertEquals(capture.inserted.length, 0);
});

Deno.test("GET is not allowed", async () => {
  const res = await handleMarketingLead(post(null, ORIGIN, "GET"));
  assertEquals(res.status, 405);
  assertEquals(await res.json(), { ok: false, error: "method_not_allowed" });
});
