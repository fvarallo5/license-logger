// POST /functions/v1/delete-account   (signed-in user's JWT required)
// Applies the account-deletion rules, removes the sign-in, then marks the request done.
// The phone shows request_account_deletion() first. This function does the delete.
import { json, pgStatus, preflight } from "../_shared/http.ts";
import { serviceClient } from "../_shared/clients.ts";
import { rateLimit } from "../_shared/rate_limit.ts";

export type DeleteAccountUser = { id: string };

export type RpcFailure = { message: string; code?: string };

export type ApplyResult = {
  data: Record<string, unknown> | null;
  error: RpcFailure | null;
};

export type StepResult = { error: RpcFailure | null };

export type DeleteAccountDeps = {
  requireUser?: (req: Request) => Promise<DeleteAccountUser | null>;
  allow?: (userId: string) => boolean;
  apply?: (userId: string) => Promise<ApplyResult>;
  deleteUser?: (userId: string) => Promise<StepResult>;
  finish?: (userId: string) => Promise<StepResult>;
};

const SOLE_OWNER = "Transfer or remove your school role on the desk first";

function defaultAllow(userId: string): boolean {
  return rateLimit(`delete-account:${userId}`, { capacity: 5, refillPerSec: 1 / 60 });
}

async function defaultRequireUser(req: Request): Promise<DeleteAccountUser | null> {
  const header = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(header)) return null;
  const { requireUser } = await import("../_shared/clients.ts");
  const user = await requireUser(req);
  return user ? { id: user.id } : null;
}

async function defaultApply(userId: string): Promise<ApplyResult> {
  const { data, error } = await serviceClient().rpc("apply_account_deletion", {
    p_user_id: userId,
  });
  if (error) return { data: null, error: { message: error.message, code: error.code } };
  const body = data && typeof data === "object" ? data as Record<string, unknown> : null;
  return { data: body, error: null };
}

async function defaultDeleteUser(userId: string): Promise<StepResult> {
  const { error } = await serviceClient().auth.admin.deleteUser(userId);
  if (!error) return { error: null };
  return { error: { message: error.message, code: error.code } };
}

async function defaultFinish(userId: string): Promise<StepResult> {
  const { error } = await serviceClient().rpc("finish_account_deletion", {
    p_user_id: userId,
  });
  if (!error) return { error: null };
  return { error: { message: error.message, code: error.code } };
}

/** A retry after the sign-in is already gone is success. */
export function userAlreadyGone(error: RpcFailure): boolean {
  const message = error.message.toLowerCase();
  return message.includes("not found") || message.includes("user not found");
}

export async function handleDeleteAccount(
  req: Request,
  deps: DeleteAccountDeps = {},
): Promise<Response> {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "POST only" }, 405);

  const requireUser = deps.requireUser ?? defaultRequireUser;
  const user = await requireUser(req);
  if (!user) return json(req, { error: "Sign in required" }, 401);

  const allow = deps.allow ?? defaultAllow;
  if (!allow(user.id)) return json(req, { error: "rate limited" }, 429);

  const apply = deps.apply ?? defaultApply;
  const applied = await apply(user.id);
  if (applied.error) {
    return json(req, { error: applied.error.message }, pgStatus(applied.error.code));
  }
  if (applied.data?.status === "refused") {
    const reason = typeof applied.data.reason === "string" ? applied.data.reason : SOLE_OWNER;
    return json(req, { error: reason }, 403);
  }

  const deleteUser = deps.deleteUser ?? defaultDeleteUser;
  const removed = await deleteUser(user.id);
  if (removed.error && !userAlreadyGone(removed.error)) {
    return json(req, { error: "Could not delete the sign-in" }, 500);
  }

  const finish = deps.finish ?? defaultFinish;
  const done = await finish(user.id);
  if (done.error) {
    return json(req, { error: "Could not mark the deletion done" }, 500);
  }

  return json(req, { status: "ok", summary: applied.data });
}
