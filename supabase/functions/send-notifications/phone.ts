// Firebase Cloud Messaging HTTP v1 for iOS and Android.
// FCM_SERVICE_ACCOUNT is the service-account JSON. When it is missing or
// unreadable, phone sends are skipped and logged. They are not failures.

export type FcmAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

export type PhoneToken = { token: string; platform: string };

export type PhoneNote = {
  id: string;
  kind: string;
  to_user_id: string | null;
  payload: Record<string, unknown>;
  idempotency_key: string;
};

export type PhoneSend = {
  account: FcmAccount;
  token: string;
  title: string;
  body: string;
  data: Record<string, string>;
  collapseKey: string;
};

export type PhoneDeps = {
  secret: string | null | undefined;
  tokens: (userId: string, pref: string) => Promise<PhoneToken[]>;
  log: (message: string) => void;
  send: (input: PhoneSend) => Promise<{ ok: boolean; error?: string }>;
};

export type PhoneResult = { status: "sent" | "skipped" | "failed"; error?: string };

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

export function readFcmAccount(raw: string | null | undefined): FcmAccount | null {
  if (raw == null || raw.trim() === "") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FcmAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key,
    };
  } catch {
    return null;
  }
}

export function preferenceFor(kind: string): string | null {
  if (kind === "drive_pending") return "drive_pending";
  if (kind === "drive_signed" || kind === "drive_rejected") return "drive_result";
  if (kind === "family_invite") return "family_invite";
  return null;
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

/** Copy and the data the phone uses to open the right drive or invite. */
export function phoneMessage(
  kind: string,
  payload: Record<string, unknown>,
): { title: string; body: string; data: Record<string, string> } | null {
  const first = text(payload.student_first_name) || "Your student";
  const driveId = text(payload.drive_id);
  const inviteId = text(payload.invite_id);
  const data = {
    kind,
    drive_id: driveId,
    student_id: text(payload.student_id),
    invite_id: inviteId,
    route: kind === "family_invite" ? "invite" : "drive",
  };
  if (kind === "drive_pending") {
    return {
      title: "Drive to sign",
      body: `${first} finished a drive. Open it to sign off.`,
      data,
    };
  }
  if (kind === "drive_signed") {
    return {
      title: "Drive signed",
      body: `${first}'s drive was signed.`,
      data,
    };
  }
  if (kind === "drive_rejected") {
    const reason = text(payload.reason);
    return {
      title: "Drive sent back",
      body: reason ? `${first}'s drive was sent back. ${reason}` : `${first}'s drive was sent back.`,
      data,
    };
  }
  if (kind === "family_invite") {
    return {
      title: "Family invite",
      body: `${first} invited you to follow their driving hours.`,
      data,
    };
  }
  return null;
}

export async function deliverPhone(note: PhoneNote, deps: PhoneDeps): Promise<PhoneResult> {
  const account = readFcmAccount(deps.secret);
  if (!account) {
    deps.log(`send-notifications: phone skipped ${note.id} (FCM_SERVICE_ACCOUNT is not set)`);
    return { status: "skipped" };
  }
  const message = phoneMessage(note.kind, note.payload ?? {});
  const pref = preferenceFor(note.kind);
  if (!message || !pref || !note.to_user_id) {
    deps.log(`send-notifications: phone skipped ${note.id} (nothing to send)`);
    return { status: "skipped" };
  }
  const tokens = await deps.tokens(note.to_user_id, pref);
  if (tokens.length === 0) {
    deps.log(`send-notifications: phone skipped ${note.id} (no device or this type is off)`);
    return { status: "skipped" };
  }
  const errors: string[] = [];
  let sent = 0;
  for (const device of tokens) {
    const result = await deps.send({
      account,
      token: device.token,
      title: message.title,
      body: message.body,
      data: message.data,
      collapseKey: note.idempotency_key.slice(0, 64),
    });
    if (result.ok) sent++;
    else if (result.error) errors.push(result.error);
  }
  if (sent > 0) return { status: "sent" };
  return { status: "failed", error: errors[0] ?? "FCM send failed" };
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "").replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function signServiceAccountJwt(
  account: FcmAccount,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: FCM_SCOPE,
    aud: "https://oauth2.googleapis.com/token",
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  })));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`)),
  );
  return `${header}.${claim}.${bytesToBase64Url(signed)}`;
}

export async function postFcmMessage(args: {
  projectId: string;
  accessToken: string;
  deviceToken: string;
  title: string;
  body: string;
  data: Record<string, string>;
  collapseKey: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; error?: string }> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${args.projectId}/messages:send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token: args.deviceToken,
        notification: { title: args.title, body: args.body },
        data: args.data,
        android: { priority: "HIGH", collapse_key: args.collapseKey },
        apns: {
          headers: { "apns-collapse-id": args.collapseKey, "apns-priority": "10" },
          payload: { aps: { sound: "default" } },
        },
      },
    }),
  });
  if (res.ok) return { ok: true };
  let error = `FCM ${res.status}`;
  try {
    const parsed = await res.json() as { error?: { status?: string } };
    if (parsed.error?.status) error = parsed.error.status;
  } catch {
    // Status alone is enough. The body can echo the device token.
  }
  return { ok: false, error };
}

export async function sendFcm(
  input: PhoneSend,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; error?: string }> {
  const assertion = await signServiceAccountJwt(input.account);
  const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!tokenRes.ok) return { ok: false, error: `FCM auth ${tokenRes.status}` };
  const tokenBody = await tokenRes.json() as { access_token?: string };
  if (!tokenBody.access_token) return { ok: false, error: "FCM auth returned no token" };
  return postFcmMessage({
    projectId: input.account.project_id,
    accessToken: tokenBody.access_token,
    deviceToken: input.token,
    title: input.title,
    body: input.body,
    data: input.data,
    collapseKey: input.collapseKey,
    fetchImpl,
  });
}
