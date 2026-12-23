import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type ApplyResult,
  type DeleteAccountUser,
  handleDeleteAccount,
  type RpcFailure,
  type StepResult,
  userAlreadyGone,
} from "./handle.ts";

const ownerMessage = "Transfer or remove your school role on the desk first";

function authed(id = "user-1"): (req: Request) => Promise<DeleteAccountUser | null> {
  return () => Promise.resolve({ id });
}

function post(): Request {
  return new Request("https://example.test/delete-account", {
    method: "POST",
    headers: {
      origin: "http://localhost:5173",
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    body: "{}",
  });
}

function okApply(): ApplyResult {
  return {
    data: {
      status: "ok",
      applied: true,
      kept: ["The school keeps Nia Brooks on its roster."],
      deleted: ["The sign-in."],
    },
    error: null,
  };
}

Deno.test("a missing sign-in is refused before any delete", async () => {
  let applied = false;
  const res = await handleDeleteAccount(post(), {
    requireUser: () => Promise.resolve(null),
    apply: () => {
      applied = true;
      return Promise.resolve(okApply());
    },
  });
  assertEquals(res.status, 401);
  assertEquals(await res.json(), { error: "Sign in required" });
  assert(!applied);
});

Deno.test("the only school owner is refused and the sign-in stays", async () => {
  let deleted = false;
  const res = await handleDeleteAccount(post(), {
    requireUser: authed(),
    allow: () => true,
    apply: () =>
      Promise.resolve({
        data: null,
        error: { message: ownerMessage, code: "42501" },
      }),
    deleteUser: () => {
      deleted = true;
      return Promise.resolve({ error: null });
    },
  });
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: ownerMessage });
  assert(!deleted);
});

Deno.test("a refused summary also stops before the sign-in is removed", async () => {
  let deleted = false;
  const res = await handleDeleteAccount(post(), {
    requireUser: authed(),
    allow: () => true,
    apply: () =>
      Promise.resolve({
        data: { status: "refused", reason: ownerMessage },
        error: null,
      }),
    deleteUser: () => {
      deleted = true;
      return Promise.resolve({ error: null });
    },
  });
  assertEquals(res.status, 403);
  assert(!deleted);
});

Deno.test("a normal account is applied, the sign-in is removed, and the request is finished", async () => {
  const order: string[] = [];
  const res = await handleDeleteAccount(post(), {
    requireUser: authed("nia"),
    allow: () => true,
    apply: (userId) => {
      order.push(`apply:${userId}`);
      return Promise.resolve(okApply());
    },
    deleteUser: (userId) => {
      order.push(`delete:${userId}`);
      return Promise.resolve({ error: null });
    },
    finish: (userId) => {
      order.push(`finish:${userId}`);
      return Promise.resolve({ error: null });
    },
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.status, "ok");
  assertEquals(order, ["apply:nia", "delete:nia", "finish:nia"]);
});

Deno.test("a sign-in that is already gone still finishes", async () => {
  let finished = false;
  const missing: RpcFailure = { message: "User not found" };
  assert(userAlreadyGone(missing));
  const res = await handleDeleteAccount(post(), {
    requireUser: authed(),
    allow: () => true,
    apply: () => Promise.resolve(okApply()),
    deleteUser: () => Promise.resolve({ error: missing } satisfies StepResult),
    finish: () => {
      finished = true;
      return Promise.resolve({ error: null });
    },
  });
  assertEquals(res.status, 200);
  assert(finished);
});

Deno.test("a deleteUser failure does not mark the request done", async () => {
  let finished = false;
  const res = await handleDeleteAccount(post(), {
    requireUser: authed(),
    allow: () => true,
    apply: () => Promise.resolve(okApply()),
    deleteUser: () => Promise.resolve({ error: { message: "auth down" } }),
    finish: () => {
      finished = true;
      return Promise.resolve({ error: null });
    },
  });
  assertEquals(res.status, 500);
  assert(!finished);
});

Deno.test("preflight does not require a JWT", async () => {
  const res = await handleDeleteAccount(
    new Request("https://example.test/delete-account", {
      method: "OPTIONS",
      headers: { origin: "http://localhost:5173" },
    }),
  );
  assertEquals(res.status, 200);
});
