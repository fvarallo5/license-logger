// Desk origins used when LL_ALLOWED_ORIGINS is unset or blank (A08).
// A configured list replaces these. "*" is never sent, even if it is configured.
const DEFAULT_ORIGINS = ["https://app.licenselogger.com", "http://localhost:5173"];

/** Origins this response may reflect. Never includes "*". */
export function allowedOrigins(): string[] {
  const raw = Deno.env.get("LL_ALLOWED_ORIGINS");
  const source = raw == null || raw.trim() === ""
    ? DEFAULT_ORIGINS
    : raw.split(",").map((s) => s.trim()).filter(Boolean);
  return source.filter((origin) => origin !== "*");
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const list = allowedOrigins();
  const allow = origin !== "" && origin !== "*" && list.includes(origin) ? origin : "";
  return {
    ...(allow ? { "Access-Control-Allow-Origin": allow, Vary: "Origin" } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

export function preflight(req: Request): Response | null {
  return req.method === "OPTIONS" ? new Response("ok", { headers: corsHeaders(req) }) : null;
}

/** Postgres error codes from our RPCs -> HTTP status. */
export function pgStatus(code?: string): number {
  switch (code) {
    case "42501":
      return 403;
    case "P0002":
      return 404;
    case "22023":
      return 400;
    case "54000":
      return 429;
    case "23505":
      return 409;
    default:
      return 500;
  }
}

/** Constant-time string compare (for shared secrets and signatures). */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/** Cron/worker functions are called by pg_cron with header x-cron-secret. */
export function requireCron(req: Request): Response | null {
  const expected = Deno.env.get("CRON_SECRET") ?? "";
  const got = req.headers.get("x-cron-secret") ?? "";
  if (!expected || !safeEqual(got, expected)) return new Response("forbidden", { status: 403 });
  return null;
}
