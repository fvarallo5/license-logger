// POST /functions/v1/geocode   (signed-in user's JWT required)
//   { "address": "4600 Silver Hill Rd, Washington, DC 20233" }
//   -> { "results": [ { "lat": 38.84, "lng": -76.92, "label": "..." } ] }
// Proxies the free US Census geocoder so the desk never calls Nominatim (A16).
import { json, preflight } from "../_shared/http.ts";
import { rateLimit } from "../_shared/rate_limit.ts";
import { readJsonLimited } from "../_shared/validate.ts";
import { censusUrl, type GeocodeHit, hitsFromCensus } from "./census.ts";

const MAX_ADDRESS = 200;
/** Burst, then about ten searches a minute per signed-in user. */
const LIMIT = { capacity: 20, refillPerSec: 1 / 6 };

export type GeocodeUser = { id: string };

export type GeocodeDeps = {
  requireUser?: (req: Request) => Promise<GeocodeUser | null>;
  fetchImpl?: typeof fetch;
  allow?: (userId: string) => boolean;
};

function cleanAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const address = value.trim().replace(/\s+/g, " ");
  if (!address || address.length > MAX_ADDRESS) return null;
  for (let i = 0; i < address.length; i++) {
    const code = address.charCodeAt(i);
    if (code < 32 || code === 127) return null;
  }
  return address;
}

async function defaultRequireUser(req: Request): Promise<GeocodeUser | null> {
  const header = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(header)) return null;
  const { requireUser } = await import("../_shared/clients.ts");
  const user = await requireUser(req);
  return user ? { id: user.id } : null;
}

function defaultAllow(userId: string): boolean {
  return rateLimit(`geocode:${userId}`, LIMIT);
}

export async function handleGeocode(req: Request, deps: GeocodeDeps = {}): Promise<Response> {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "POST only" }, 405);

  const requireUser = deps.requireUser ?? defaultRequireUser;
  const user = await requireUser(req);
  if (!user) return json(req, { error: "Sign in required" }, 401);

  const allow = deps.allow ?? defaultAllow;
  if (!allow(user.id)) return json(req, { error: "rate limited" }, 429);

  const parsed = await readJsonLimited(req, 4_000);
  if (!parsed.ok) return json(req, { error: "invalid request" }, parsed.response.status);
  const body = (parsed.body ?? {}) as Record<string, unknown>;
  const address = cleanAddress(body.address);
  if (!address) return json(req, { error: "address required" }, 400);

  const fetchImpl = deps.fetchImpl ?? fetch;
  let upstream: Response;
  try {
    upstream = await fetchImpl(censusUrl(address), {
      headers: { Accept: "application/json", "User-Agent": "LicenseLogger/geocode" },
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    return json(req, { error: "address search unavailable" }, 502);
  }
  if (!upstream.ok) return json(req, { error: "address search unavailable" }, 502);

  let payload: unknown;
  try {
    payload = await upstream.json();
  } catch {
    return json(req, { error: "address search unavailable" }, 502);
  }
  const results: GeocodeHit[] = hitsFromCensus(payload);
  return json(req, { results });
}
