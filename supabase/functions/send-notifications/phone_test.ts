import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  deliverPhone,
  phoneMessage,
  type PhoneNote,
  type PhoneSend,
  postFcmMessage,
  readFcmAccount,
  signServiceAccountJwt,
} from "./phone.ts";

const secret = JSON.stringify({
  project_id: "license-logger-test",
  client_email: "push@example.invalid",
  private_key: "not-used-by-the-mock",
});

function note(kind: string, payload: Record<string, unknown>): PhoneNote {
  return {
    id: `id-${kind}`,
    kind,
    to_user_id: "user-1",
    payload,
    idempotency_key: `key-${kind}`,
  };
}

Deno.test("each phone notice names the drive or the invite", () => {
  const pending = phoneMessage("drive_pending", {
    drive_id: "drive-1",
    student_id: "student-1",
    student_first_name: "Maya",
  });
  const signed = phoneMessage("drive_signed", { drive_id: "drive-2", student_first_name: "Maya" });
  const rejected = phoneMessage("drive_rejected", {
    drive_id: "drive-3",
    student_first_name: "Maya",
    reason: "Wrong day logged",
  });
  const invite = phoneMessage("family_invite", {
    invite_id: "invite-1",
    student_id: "student-1",
    student_first_name: "Maya",
  });
  assertEquals(pending?.data.kind, "drive_pending");
  assertEquals(pending?.data.drive_id, "drive-1");
  assertEquals(pending?.data.route, "drive");
  assertEquals(signed?.data.drive_id, "drive-2");
  assertEquals(rejected?.data.drive_id, "drive-3");
  assert(rejected?.body.includes("Wrong day logged"));
  assertEquals(invite?.data.kind, "family_invite");
  assertEquals(invite?.data.invite_id, "invite-1");
  assertEquals(invite?.data.route, "invite");
  assertEquals(invite?.data.drive_id, "");
});

Deno.test("the three events create a phone notification when a device is registered", async () => {
  const events = [
    note("drive_pending", { drive_id: "drive-1", student_id: "student-1", student_first_name: "Maya" }),
    note("drive_signed", { drive_id: "drive-2", student_id: "student-1", student_first_name: "Maya" }),
    note("family_invite", { invite_id: "invite-1", student_id: "student-1", student_first_name: "Maya" }),
  ];
  const sent: PhoneSend[] = [];
  for (const event of events) {
    const result = await deliverPhone(event, {
      secret,
      tokens: () => Promise.resolve([{ token: "device-token", platform: "ios" }]),
      log: () => {},
      send: (input) => {
        sent.push(input);
        return Promise.resolve({ ok: true });
      },
    });
    assertEquals(result.status, "sent");
  }
  assertEquals(sent.map((row) => row.data.kind), ["drive_pending", "drive_signed", "family_invite"]);
  assertEquals(sent[0].data.drive_id, "drive-1");
  assertEquals(sent[1].data.drive_id, "drive-2");
  assertEquals(sent[2].data.invite_id, "invite-1");
  assertEquals(sent[2].data.route, "invite");
});

Deno.test("a rejection is a phone notification too", async () => {
  const sent: PhoneSend[] = [];
  const result = await deliverPhone(
    note("drive_rejected", { drive_id: "drive-3", student_first_name: "Maya", reason: "Wrong day logged" }),
    {
      secret,
      tokens: () => Promise.resolve([{ token: "device-token", platform: "android" }]),
      log: () => {},
      send: (input) => {
        sent.push(input);
        return Promise.resolve({ ok: true });
      },
    },
  );
  assertEquals(result.status, "sent");
  assertEquals(sent[0].data.kind, "drive_rejected");
  assertEquals(sent[0].data.drive_id, "drive-3");
});

Deno.test("turning a type off stops the phone send", async () => {
  let posted = 0;
  const result = await deliverPhone(note("drive_pending", { drive_id: "drive-1" }), {
    secret,
    tokens: () => Promise.resolve([]),
    log: () => {},
    send: () => {
      posted++;
      return Promise.resolve({ ok: true });
    },
  });
  assertEquals(result.status, "skipped");
  assertEquals(posted, 0);
});

Deno.test("a missing FCM secret skips the phone send and does not fail it", async () => {
  let posted = 0;
  const logs: string[] = [];
  const result = await deliverPhone(note("family_invite", { invite_id: "invite-1" }), {
    secret: "",
    tokens: () => Promise.resolve([{ token: "device-token", platform: "ios" }]),
    log: (message) => logs.push(message),
    send: () => {
      posted++;
      return Promise.resolve({ ok: true });
    },
  });
  assertEquals(result.status, "skipped");
  assertEquals(posted, 0);
  assert(logs[0].includes("FCM_SERVICE_ACCOUNT"));
  assertEquals(readFcmAccount("not json"), null);
});

Deno.test("the FCM request carries the notice and does not log the device token", async () => {
  let url = "";
  let body = "";
  const result = await postFcmMessage({
    projectId: "license-logger-test",
    accessToken: "access-token",
    deviceToken: "device-token-secret",
    title: "Drive to sign",
    body: "Maya finished a drive. Open it to sign off.",
    data: { kind: "drive_pending", drive_id: "drive-1", student_id: "student-1", invite_id: "", route: "drive" },
    collapseKey: "drive_pending:phone:drive-1",
    fetchImpl: (input, init) => {
      url = String(input);
      body = String(init?.body ?? "");
      return Promise.resolve(new Response("{}", { status: 200 }));
    },
  });
  assertEquals(result.ok, true);
  assertEquals(url, "https://fcm.googleapis.com/v1/projects/license-logger-test/messages:send");
  const parsed = JSON.parse(body) as { message: { token: string; data: { kind: string; drive_id: string } } };
  assertEquals(parsed.message.token, "device-token-secret");
  assertEquals(parsed.message.data.kind, "drive_pending");
  assertEquals(parsed.message.data.drive_id, "drive-1");
  assert(!result.error?.includes("device-token-secret"));
});

Deno.test("a service-account JWT is signed with the private key", async () => {
  const key = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", key.privateKey));
  let bin = "";
  for (const byte of pkcs8) bin += String.fromCharCode(byte);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin)}\n-----END PRIVATE KEY-----`;
  const jwt = await signServiceAccountJwt({
    project_id: "license-logger-test",
    client_email: "push@example.invalid",
    private_key: pem,
  }, 1_700_000_000);
  const [header, claim, signature] = jwt.split(".");
  const pad = (part: string) => part.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - part.length % 4) % 4);
  const headerJson = JSON.parse(atob(pad(header))) as { alg: string };
  const claimJson = JSON.parse(atob(pad(claim))) as { iss: string; scope: string };
  assertEquals(headerJson.alg, "RS256");
  assertEquals(claimJson.iss, "push@example.invalid");
  assert(claimJson.scope.includes("firebase.messaging"));
  const sig = Uint8Array.from(atob(pad(signature)), (c) => c.charCodeAt(0));
  const verified = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key.publicKey,
    sig,
    new TextEncoder().encode(`${header}.${claim}`),
  );
  assert(verified);
});
