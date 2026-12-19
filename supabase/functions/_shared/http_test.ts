import { assert, assertEquals } from "jsr:@std/assert@1";
import { allowedOrigins, corsHeaders, json, preflight } from "./http.ts";

const PROD = "https://app.licenselogger.com";
const LOCAL = "http://localhost:5173";

function withOrigins(value: string | null, run: () => void): void {
  const previous = Deno.env.get("LL_ALLOWED_ORIGINS");
  try {
    if (value === null) Deno.env.delete("LL_ALLOWED_ORIGINS");
    else Deno.env.set("LL_ALLOWED_ORIGINS", value);
    run();
  } finally {
    if (previous === undefined) Deno.env.delete("LL_ALLOWED_ORIGINS");
    else Deno.env.set("LL_ALLOWED_ORIGINS", previous);
  }
}

function request(origin: string, method = "POST"): Request {
  return new Request("https://example.test/qbo-connect", {
    method,
    headers: { origin },
  });
}

function echoed(origin: string, method = "POST"): string | undefined {
  return corsHeaders(request(origin, method))["Access-Control-Allow-Origin"];
}

Deno.test("unset LL_ALLOWED_ORIGINS allows the desk origins and never a star", () => {
  withOrigins(null, () => {
    assertEquals(allowedOrigins(), [PROD, LOCAL]);
    assertEquals(echoed(PROD), PROD);
    assertEquals(echoed(LOCAL), LOCAL);
    assertEquals(corsHeaders(request(LOCAL)).Vary, "Origin");
    assert(!allowedOrigins().includes("*"));
    assert(echoed(PROD) !== "*");
  });
});

Deno.test("a blank LL_ALLOWED_ORIGINS is treated as unset", () => {
  withOrigins("  ", () => {
    assertEquals(echoed(LOCAL), LOCAL);
    assertEquals(echoed(PROD), PROD);
  });
});

Deno.test("a disallowed origin gets no allow-origin header and never a star", () => {
  withOrigins(null, () => {
    const headers = corsHeaders(request("https://evil.example"));
    assertEquals(headers["Access-Control-Allow-Origin"], undefined);
    assertEquals(headers.Vary, undefined);
    assert(!Object.values(headers).includes("*"));
    assertEquals(echoed("*"), undefined);
  });
});

Deno.test("a configured list replaces the defaults and drops a star", () => {
  withOrigins("https://staging.example, *", () => {
    assertEquals(allowedOrigins(), ["https://staging.example"]);
    assertEquals(echoed("https://staging.example"), "https://staging.example");
    assertEquals(echoed(LOCAL), undefined);
    assertEquals(echoed(PROD), undefined);
    assert(!Object.values(corsHeaders(request("https://staging.example"))).includes("*"));
  });
});

Deno.test("preflight allows the desk origin and refuses a stranger", () => {
  withOrigins(null, () => {
    const allowed = preflight(request(LOCAL, "OPTIONS"));
    assert(allowed !== null);
    assertEquals(allowed.status, 200);
    assertEquals(allowed.headers.get("access-control-allow-origin"), LOCAL);
    assertEquals(allowed.headers.get("access-control-allow-methods"), "POST, GET, OPTIONS");
    assertEquals(
      allowed.headers.get("access-control-allow-headers"),
      "authorization, x-client-info, apikey, content-type",
    );
    assert(allowed.headers.get("access-control-allow-origin") !== "*");

    const blocked = preflight(request("https://evil.example", "OPTIONS"));
    assert(blocked !== null);
    assertEquals(blocked.status, 200);
    assertEquals(blocked.headers.get("access-control-allow-origin"), null);
    assert(![...blocked.headers.values()].includes("*"));

    assertEquals(preflight(request(LOCAL, "POST")), null);
  });
});

Deno.test("json responses echo only an allowed origin", () => {
  withOrigins(null, () => {
    const ok = json(request(PROD), { ok: true });
    assertEquals(ok.headers.get("access-control-allow-origin"), PROD);
    assertEquals(ok.headers.get("content-type"), "application/json");
    const no = json(request("https://evil.example"), { ok: false }, 403);
    assertEquals(no.status, 403);
    assertEquals(no.headers.get("access-control-allow-origin"), null);
  });
});
