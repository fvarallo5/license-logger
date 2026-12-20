import { assert, assertEquals } from "jsr:@std/assert@1";
import { hitsFromCensus } from "./census.ts";
import { type GeocodeUser, handleGeocode } from "./handle.ts";
import { rateLimit } from "../_shared/rate_limit.ts";
import silverHill from "./fixtures/silver_hill.json" with { type: "json" };
import noMatch from "./fixtures/no_match.json" with { type: "json" };

function authed(id = "user-1"): (req: Request) => Promise<GeocodeUser | null> {
  return () => Promise.resolve({ id });
}

function post(body: unknown, origin = "http://localhost:5173"): Request {
  return new Request("https://example.test/geocode", {
    method: "POST",
    headers: {
      origin,
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function recorded(body: unknown, status = 200): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    );
}

Deno.test("recorded Census match becomes lat, lng, and label", async () => {
  const res = await handleGeocode(post({ address: "4600 Silver Hill Rd, Washington, DC 20233" }), {
    requireUser: authed(),
    allow: () => true,
    fetchImpl: recorded(silverHill),
  });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    results: [
      {
        lat: 38.84505589808,
        lng: -76.92836638093,
        label: "4600 SILVER HILL RD, WASHINGTON, DC, 20233",
      },
    ],
  });
  assertEquals(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
});

Deno.test("recorded Census miss is an empty list", async () => {
  const res = await handleGeocode(post({ address: "zzzz not a place 99999" }), {
    requireUser: authed(),
    allow: () => true,
    fetchImpl: recorded(noMatch),
  });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { results: [] });
});

Deno.test("a missing or invalid JWT is refused before any lookup", async () => {
  let called = false;
  const fetchImpl: typeof fetch = () => {
    called = true;
    return Promise.resolve(new Response("no"));
  };
  const missing = await handleGeocode(post({ address: "1 Main St" }), {
    requireUser: () => Promise.resolve(null),
    fetchImpl,
  });
  assertEquals(missing.status, 401);
  assertEquals(await missing.json(), { error: "Sign in required" });
  assert(!called);

  const noHeader = new Request("https://example.test/geocode", {
    method: "POST",
    body: JSON.stringify({ address: "1 Main St" }),
  });
  const open = await handleGeocode(noHeader, { fetchImpl });
  assertEquals(open.status, 401);
  assert(!called);
});

Deno.test("each user has their own rate limit", async () => {
  const stamp = crypto.randomUUID();
  const allow = (userId: string) => rateLimit(`geocode-test:${stamp}:${userId}`, { capacity: 1, refillPerSec: 0 });
  const deps = { allow, fetchImpl: recorded(noMatch) };
  const first = await handleGeocode(post({ address: "1 Main St, Austin, TX" }), {
    ...deps,
    requireUser: authed("ada"),
  });
  const second = await handleGeocode(post({ address: "1 Main St, Austin, TX" }), {
    ...deps,
    requireUser: authed("ada"),
  });
  const other = await handleGeocode(post({ address: "1 Main St, Austin, TX" }), {
    ...deps,
    requireUser: authed("bea"),
  });
  assertEquals(first.status, 200);
  assertEquals(second.status, 429);
  assertEquals(await second.json(), { error: "rate limited" });
  assertEquals(other.status, 200);
});

Deno.test("a blank address is rejected and the Census call is skipped", async () => {
  let called = false;
  const fetchImpl: typeof fetch = () => {
    called = true;
    return Promise.resolve(new Response("{}"));
  };
  const res = await handleGeocode(post({ address: "   " }), { requireUser: authed(), allow: () => true, fetchImpl });
  assertEquals(res.status, 400);
  assert(!called);
});

Deno.test("an upstream failure stays a 502 and does not echo the Census body", async () => {
  const res = await handleGeocode(post({ address: "1 Main St, Austin, TX" }), {
    requireUser: authed(),
    allow: () => true,
    fetchImpl: recorded({ error: "secret upstream detail" }, 503),
  });
  assertEquals(res.status, 502);
  const body = await res.json();
  assertEquals(body, { error: "address search unavailable" });
  assert(!JSON.stringify(body).includes("secret"));
});

Deno.test("hitsFromCensus keeps five matches and drops a bad coordinate", () => {
  const matches = Array.from({ length: 6 }, (_, i) => ({
    matchedAddress: `Match ${i}`,
    coordinates: { x: -90 - i, y: 30 + i },
  }));
  matches.push({ matchedAddress: "Broken", coordinates: { x: 999, y: 0 } });
  const hits = hitsFromCensus({ result: { addressMatches: matches } });
  assertEquals(hits.length, 5);
  assertEquals(hits[0], { lat: 30, lng: -90, label: "Match 0" });
  assertEquals(hits[4]?.label, "Match 4");
});

Deno.test("preflight does not require a JWT", async () => {
  const res = await handleGeocode(
    new Request("https://example.test/geocode", { method: "OPTIONS", headers: { origin: "http://localhost:5173" } }),
  );
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-origin"), "http://localhost:5173");
});
