// Push notifications.
//
//   CRON (hourly, header x-cron-secret):  { action: "daily_reminders" }
//     Players whose local time is 9am and who haven't played today's
//     challenge get one reminder. Behind the daily_reminders flag.
//     The same run warns players whose streak of 2+ days is about to end
//     (evening, their time). Behind the streak_reminders flag.
//   DATABASE (same header):  { action: "friend_request", request_id }
//     Sent by a trigger when a player gets a friend request. Behind the
//     friend_request_push flag.
//   PLAYER (Authorization: their token):  { action: "nudge", friend_id }
//     Nudge a friend who hasn't played today. One per friend per day,
//     behind the nudges flag.
//   PLAYER:  { action: "room_invite", code, friend_id? }
//     Invite one friend, or all of them, to the game room the player is in.
//     Friends with the app open hear about it from the database; this adds a
//     push for everyone else. Behind the room_invites flag.
//
// iOS devices are reached through APNs directly (token-based auth, .p8 key);
// Android devices through Firebase Cloud Messaging (HTTP v1, service account).
// Either side is skipped, not an error, until its secrets are set:
//   APNS_KEY (contents of the .p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID
//   FCM_SERVICE_ACCOUNT (the service account JSON)
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface Device {
  token: string;
  platform: "ios" | "android";
  apns_env: "sandbox" | "production" | null;
}

interface Message {
  title: string;
  body: string;
  url: string; // in-app route to open on tap
  ttl?: number; // seconds to keep trying a phone that's offline; default is up to the push service
}

// ------------------------------------------------------------ JWT helpers
const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data as ArrayBuffer);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

async function signJwt(header: object, claims: object, key: CryptoKey, algorithm: AlgorithmIdentifier | EcdsaParams) {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(input));
  return `${input}.${b64url(sig)}`;
}

// ------------------------------------------------------------ APNs (iOS)
const APNS_HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" };
let apnsJwt: { token: string; at: number } | null = null;

function apnsConfigured() {
  return !!(Deno.env.get("APNS_KEY") && Deno.env.get("APNS_KEY_ID") && Deno.env.get("APNS_TEAM_ID") && Deno.env.get("APNS_BUNDLE_ID"));
}

async function apnsToken(): Promise<string> {
  // Apple wants the token refreshed at most every 20-60 minutes.
  if (apnsJwt && Date.now() - apnsJwt.at < 40 * 60_000) return apnsJwt.token;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(Deno.env.get("APNS_KEY")!),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const token = await signJwt(
    { alg: "ES256", kid: Deno.env.get("APNS_KEY_ID") },
    { iss: Deno.env.get("APNS_TEAM_ID"), iat: Math.floor(Date.now() / 1000) },
    key,
    { name: "ECDSA", hash: "SHA-256" },
  );
  apnsJwt = { token, at: Date.now() };
  return token;
}

/** Returns "sent" | "gone" (forget the token) | "failed"; may switch the token's APNs environment. */
async function sendApns(admin: SupabaseClient, d: Device, m: Message): Promise<string> {
  const first = d.apns_env ?? "production";
  const order: ("production" | "sandbox")[] = first === "production" ? ["production", "sandbox"] : ["sandbox", "production"];
  for (const env of order) {
    const res = await fetch(`${APNS_HOSTS[env]}/3/device/${d.token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${await apnsToken()}`,
        "apns-topic": Deno.env.get("APNS_BUNDLE_ID")!,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
        ...(m.ttl ? { "apns-expiration": String(Math.floor(Date.now() / 1000) + m.ttl) } : {}),
      },
      body: JSON.stringify({ aps: { alert: { title: m.title, body: m.body }, sound: "default" }, url: m.url }),
    });
    if (res.ok) {
      if (env !== first) await admin.rpc("forget_push_token", { p_token: d.token, p_apns_env: env });
      return "sent";
    }
    const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? String(res.status);
    if (res.status === 410 || reason === "Unregistered") {
      await admin.rpc("forget_push_token", { p_token: d.token });
      return "gone";
    }
    // A development build's token is rejected by production (and vice versa): try the other host.
    if (reason === "BadDeviceToken" && env === order[0]) continue;
    console.error(`APNs ${env} ${res.status} ${reason}`);
    return "failed";
  }
  await admin.rpc("forget_push_token", { p_token: d.token });
  return "gone";
}

// ------------------------------------------------------------ FCM (Android)
let fcmAccess: { token: string; exp: number; project: string } | null = null;

function fcmConfigured() {
  return !!Deno.env.get("FCM_SERVICE_ACCOUNT");
}

async function fcmAuth(): Promise<{ token: string; project: string }> {
  if (fcmAccess && Date.now() < fcmAccess.exp - 60_000) return fcmAccess;
  const sa = JSON.parse(Deno.env.get("FCM_SERVICE_ACCOUNT")!) as {
    client_email: string;
    private_key: string;
    project_id: string;
  };
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const assertion = await signJwt(
    { alg: "RS256", typ: "JWT" },
    {
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    },
    key,
    { name: "RSASSA-PKCS1-v1_5" },
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  fcmAccess = { token: data.access_token, exp: Date.now() + data.expires_in * 1000, project: sa.project_id };
  return fcmAccess;
}

async function sendFcm(admin: SupabaseClient, d: Device, m: Message): Promise<string> {
  const { token, project } = await fcmAuth();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token: d.token,
        notification: { title: m.title, body: m.body },
        data: { url: m.url },
        android: { priority: "high", ...(m.ttl ? { ttl: `${m.ttl}s` } : {}) },
      },
    }),
  });
  if (res.ok) return "sent";
  const text = await res.text();
  if (res.status === 404 || text.includes("UNREGISTERED")) {
    await admin.rpc("forget_push_token", { p_token: d.token });
    return "gone";
  }
  console.error(`FCM ${res.status} ${text.slice(0, 300)}`);
  return "failed";
}

// ------------------------------------------------------------ fan-out
async function sendAll(admin: SupabaseClient, devices: Device[], m: Message) {
  const tally: Record<string, number> = { sent: 0, gone: 0, failed: 0, skipped: 0 };
  await Promise.all(
    devices.map(async (d) => {
      try {
        let r = "skipped";
        if (d.platform === "ios" && apnsConfigured()) r = await sendApns(admin, d, m);
        if (d.platform === "android" && fcmConfigured()) r = await sendFcm(admin, d, m);
        tally[r]++;
      } catch (err) {
        console.error("push failed:", err);
        tally.failed++;
      }
    }),
  );
  return tally;
}

type Reminder = Device & { user_id: string };
type DailyReminder = Reminder & { friends_played: number };
type StreakReminder = Reminder & { streak: number; hours_left: number };

/** Claims one kind of reminder and sends it. Returns the tally, or null if it failed. */
async function sendReminders<R extends Reminder>(
  admin: SupabaseClient,
  claim: string,
  args: Record<string, unknown>,
  message: (row: R) => Message,
) {
  try {
    const { data, error } = await admin.rpc(claim, args);
    if (error) throw error;
    const rows = (data ?? []) as R[];
    // Devices that get the same text are sent together.
    const batches = new Map<string, { message: Message; devices: Device[] }>();
    for (const r of rows) {
      const m = message(r);
      const key = JSON.stringify(m);
      const batch = batches.get(key) ?? { message: m, devices: [] };
      batch.devices.push(r);
      batches.set(key, batch);
    }
    const totals: Record<string, number> = { sent: 0, gone: 0, failed: 0, skipped: 0 };
    for (const b of batches.values()) {
      const t = await sendAll(admin, b.devices, b.message);
      for (const k of Object.keys(totals)) totals[k] += t[k];
    }
    return { players: new Set(rows.map((r) => r.user_id)).size, ...totals };
  } catch (err) {
    console.error(`${claim} failed:`, err);
    return null;
  }
}

// ------------------------------------------------------------ handler
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = (await req.json().catch(() => ({}))) as { action?: string; friend_id?: string; code?: string; request_id?: string };

  // ---- hourly reminders (pg_cron) and friend requests (database trigger)
  const sentSecret = req.headers.get("x-cron-secret");
  if (sentSecret) {
    const cronSecret = Deno.env.get("CRON_SECRET");
    if (!cronSecret || sentSecret !== cronSecret) return json({ error: "Bad cron secret" }, 401);
    if (body.action === "friend_request" && body.request_id) {
      const { data, error } = await admin.rpc("claim_friend_request_push", { p_id: body.request_id });
      if (error) {
        console.error("claim_friend_request_push failed:", error);
        return json({ error: "Couldn't send" }, 500);
      }
      const [request] = (data ?? []) as { from_name: string; tokens: Device[] }[];
      if (!request) return json({ result: "nothing_to_send" });
      const tally = await sendAll(admin, request.tokens, {
        title: `👋 ${request.from_name} wants to be friends`,
        body: "Accept to compare scores and challenge each other.",
        url: "/friends",
      });
      return json({ result: "ok", ...tally });
    }
    if (body.action !== "daily_reminders") return json({ error: "Unknown cron action" }, 400);

    // Two independent kinds: one failing must not hold back the other.
    const [daily, streaks] = await Promise.all([
      sendReminders(admin, "claim_daily_reminders", { p_hour: 9 }, (r: DailyReminder) => ({
        title: "Today's Zaggle is live ⚡",
        body: r.friends_played > 0
          ? `${r.friends_played} ${r.friends_played === 1 ? "friend has" : "friends have"} played. Can you beat them?`
          : "Same letters for everyone. One run, 60 seconds.",
        url: "/daily",
      })),
      sendReminders(admin, "claim_streak_reminders", {}, (r: StreakReminder) => ({
        title: `🔥 Your ${r.streak}-day streak ends in ${r.hours_left}h`,
        body: "One 60-second run keeps it alive.",
        url: "/daily",
      })),
    ]);
    console.log("reminders:", JSON.stringify({ daily, streaks }));
    return json({ daily, streaks }, daily && streaks ? 200 : 500);
  }

  // ---- everything else comes from a signed-in player
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);

  // ---- game room invitations
  if (body.action === "room_invite" && /^[A-Z]{4}$/.test(body.code ?? "")) {
    const { data, error } = await admin.rpc("claim_room_invites", {
      p_from: user.id,
      p_code: body.code,
      p_to: body.friend_id ?? null,
    });
    if (error) {
      console.error("claim_room_invites failed:", error);
      return json({ error: "Couldn't invite" }, 500);
    }
    const invites = (data ?? []) as { user_id: string | null; result: string; from_name: string | null; tokens: Device[] }[];
    // The invitation is already saved, so a push that fails doesn't undo it.
    await sendAll(admin, invites.flatMap((i) => i.tokens), {
      title: `💌 A letter from ${invites[0]?.from_name ?? "a friend"}`,
      body: `You're invited to a live Zaggle round. Room ${body.code} is open!`,
      url: `/room?code=${body.code}`,
      ttl: 5 * 60, // a phone that comes back later has probably missed the round
    });
    return json({ invites: invites.map(({ user_id, result }) => ({ user_id, result })) });
  }

  // ---- nudge
  if (body.action !== "nudge" || !body.friend_id) return json({ error: "Unknown action" }, 400);
  const { data: claim, error } = await admin.rpc("claim_nudge", { p_from: user.id, p_to: body.friend_id });
  if (error) {
    console.error("claim_nudge failed:", error);
    return json({ error: "Couldn't nudge" }, 500);
  }
  const c = claim as { result: string; from_name?: string; tokens?: Device[] };
  if (c.result !== "ok") return json({ result: c.result });

  const tally = await sendAll(admin, c.tokens ?? [], {
    title: `${c.from_name ?? "A friend"} nudged you 👀`,
    body: "Today's Zaggle is waiting. Can you beat their score?",
    url: "/daily",
  });
  if (tally.sent === 0) {
    // Nothing was delivered, so give today's nudge back and say so.
    console.error("nudge reached no device:", JSON.stringify(tally));
    const { data: day, error: dayError } = await admin.rpc("challenge_day");
    const releaseError = dayError ??
      (await admin.from("nudges").delete().match({ from_user: user.id, to_user: body.friend_id, day })).error;
    if (releaseError) console.error("nudge release failed:", releaseError);
    return json({ result: "unreachable", ...tally });
  }
  return json({ result: "ok", ...tally });
});
