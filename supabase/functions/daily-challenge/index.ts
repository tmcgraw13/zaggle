// Daily challenge letters.
//
// DROP (pg_cron, every hour, header x-cron-secret): POST { action: "drop" }
//   Creates today's challenge if it doesn't exist yet, so letters arrive at 4am
//   and a missed run is made up an hour later. Once they exist it's a no-op.
//   Three candidates are drawn, each played through by the dictionary first
//   (../_shared/game.ts, funSequence) so dull or stuck ones never get further.
//   When `ai_enabled` is on, the AI then reviews all three in one call:
//   (../_shared/review.ts, shared with game rooms)
//   - It approves one that scores MIN_SCORE or better -> that one goes live.
//   - Nothing is good enough -> three new candidates and another review, up to
//     MAX_REVIEWS calls. After that the best inoffensive one goes live.
//   - AI off, or every call failed -> the best candidate by the dictionary goes
//     live; the error is shown in the admin panel and logged in ai_usage.
//   - Everything reviewed was offensive -> held as "needs_attention".
//
// ADMIN (signed-in admin): POST { action: "generate" | "review", date?: "YYYY-MM-DD" }
//   Manual overrides from the admin panel, with extra, logged AI calls when AI is
//   on. "review" checks the current letters and replaces them if they fail.
//
// Dates are challenge days in CHALLENGE_TIMEZONE (default America/New_York) that
// roll over at DROP_HOUR (default 4am), so players keep yesterday's letters
// from midnight to 4am.
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import { funSequence } from "../_shared/game.ts";
import { decide, type Decision } from "../_shared/review.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// ---------------------------------------------------------------- letters
const SEQUENCE_LENGTH = 150; // far more than anyone plays in 60 seconds
const CANDIDATES = 3;
const drawCandidates = () => Array.from({ length: CANDIDATES }, () => funSequence(SEQUENCE_LENGTH).letters);

const FEATURE = "daily_challenge_review";
const MAX_REVIEWS = 3; // AI calls per drop, counting failed ones
const review = (admin: SupabaseClient, first: string[], triggeredBy: string | null, autoPublish: boolean) =>
  decide(admin, { feature: FEATURE, first, draw: drawCandidates, maxReviews: MAX_REVIEWS, triggeredBy, autoPublish });

const TIMEZONE = Deno.env.get("CHALLENGE_TIMEZONE") ?? "America/New_York";

const DROP_HOUR = Number(Deno.env.get("CHALLENGE_DROP_HOUR") ?? 4);

/**
 * Challenge date (YYYY-MM-DD), offset by N days. The day rolls over at
 * DROP_HOUR in the challenge time zone: the calendar date of (now − DROP_HOUR h).
 */
function challengeDay(offsetDays = 0): string {
  const d = new Date(Date.now() - DROP_HOUR * 3_600_000 + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(d);
}

// ---------------------------------------------------------------- handler
async function save(admin: SupabaseClient, date: string, row: Decision) {
  const { data, error } = await admin
    .from("daily_challenges")
    .upsert({ challenge_date: date, ...row })
    .select("*")
    .single();
  if (error) {
    console.error("daily-challenge save failed:", error);
    return json({ error: "Failed to save challenge" }, 500);
  }
  return json({ challenge: data });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const body = await req.json().catch(() => ({}));

  // ---- Hourly drop, called by pg_cron with the shared secret.
  const cronSecret = Deno.env.get("CRON_SECRET");
  const sentSecret = req.headers.get("x-cron-secret");
  if (sentSecret) {
    if (!cronSecret || sentSecret !== cronSecret) return json({ error: "Bad cron secret" }, 401);
    if (body.action !== "drop") return json({ error: "Cron can only drop" }, 400);

    // Close out finished days and weeks first (idempotent, no AI involved).
    const { data: winners, error: winnersError } = await admin.rpc("record_winners");
    if (winnersError) console.error("record_winners failed:", winnersError);
    else console.log("record_winners:", JSON.stringify(winners));

    const date = challengeDay(0);
    const { data: existing } = await admin
      .from("daily_challenges").select("challenge_date, status").eq("challenge_date", date).maybeSingle();
    if (existing && existing.status !== "pending" && existing.status !== "rejected") {
      return json({ skipped: true, reason: `already ${existing.status}`, date });
    }
    const row = await review(admin, drawCandidates(), null, true);
    console.log(`daily-challenge drop ${date}: ${row.status} (${row.reviewed_by ?? "unreviewed"})`);
    return save(admin, date, row);
  }

  // ---- Admin overrides from the panel.
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);
  const { data: adminRow } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!adminRow) return json({ error: "Admins only" }, 403);

  const action: string = body.action ?? "generate";
  const date: string = body.date ?? challengeDay(0);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "date must be YYYY-MM-DD" }, 400);

  const { data: existing } = await admin.from("daily_challenges").select("*").eq("challenge_date", date).maybeSingle();
  const live = existing?.status === "approved" && date <= challengeDay(0);

  if (action === "generate") {
    if (live) return json({ error: "That challenge is live; it can't be regenerated." }, 409);
    // Manual generations wait for your approval unless the AI approves them.
    return save(admin, date, await review(admin, drawCandidates(), user.id, false));
  }
  if (action === "review") {
    if (!existing) return json({ error: "No challenge for that date yet" }, 404);
    if (live) return json({ error: "That challenge is live." }, 409);
    return save(admin, date, await review(admin, [existing.letters], user.id, false));
  }
  return json({ error: "Unknown action" }, 400);
});
