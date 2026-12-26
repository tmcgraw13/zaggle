// Daily challenge letters.
//
// DROP (pg_cron, every hour, header x-cron-secret): POST { action: "drop" }
//   Creates today's challenge if it doesn't exist yet, so letters arrive at 4am
//   and a missed run is made up an hour later. Once they exist it's a no-op.
//   Three candidates are drawn, each played through by the dictionary first
//   (../_shared/game.ts, funSequence) so dull or stuck ones never get further.
//   When `ai_enabled` is on, the AI then reviews all three in one call:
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
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.24.0/helpers/beta/zod";
import { z } from "npm:zod@4";
import { funSequence, simulate } from "../_shared/game.ts";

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

// ---------------------------------------------------------------- AI review
const FEATURE = "daily_challenge_review";
const DEFAULT_MODEL = "claude-opus-5-5";
const MAX_REVIEWS = 3; // AI calls per drop, counting failed ones
const MIN_SCORE = 3; // opening-hand score (1-5) a sequence needs to go live
const CALL_TIMEOUT_MS = 40_000;
const NO_NEW_CALL_AFTER_MS = 65_000; // the whole drop has to fit in the cron call's 120 seconds

interface Prices {
  input: number;
  output: number;
  cache_read: number;
}

interface AiConfig {
  ready: boolean;
  reason?: string;
  provider?: "anthropic" | "openai";
  model?: string;
  key_id?: string | null;
  api_key?: string | null;
  prices?: Prices; // USD per million tokens, from public.ai_models
}

type Usage = { input: number; output: number; cacheRead: number };
interface ReviewResult {
  review: Review | null;
  status: "ok" | "refused" | "error";
  model: string | null;
  usage: Usage;
  error?: string;
}

/** Feature settings from the admin panel (global switch, feature switch, key, model). */
async function getAiConfig(admin: SupabaseClient): Promise<AiConfig> {
  const { data, error } = await admin.rpc("get_ai_config", { p_feature: FEATURE });
  if (error) return { ready: false, reason: `Couldn't read AI settings: ${error.message}` };
  return data as AiConfig;
}

const CandidateReviewSchema = z.object({
  candidate: z.number().int(),
  verdict: z.enum(["approve", "reject"]),
  opening_hand_score: z.number().int(),
  issues: z.array(
    z.object({
      kind: z.enum(["offensive", "unplayable", "too_hard", "dull", "other"]),
      detail: z.string(),
    }),
  ),
});
const ReviewSchema = z.object({
  candidates: z.array(CandidateReviewSchema),
  chosen_candidate: z.number().int().nullable(),
  summary: z.string(),
});
type Review = z.infer<typeof ReviewSchema>;

const SYSTEM_PROMPT = `You review candidate letter sequences for Zaggle's daily word challenge before one is published to every player.

How the game uses the sequence: each player starts with the first 7 letters as their hand. When they play a word, the used tiles are replaced by the next letters in the sequence, in order. "_" is a blank that can stand for any letter. Players have 60 seconds.

Reject the sequence if any of these is true:
- offensive: a slur, sexual term, or other word that would embarrass the game appears as a contiguous run of letters, or is obviously formable from the opening hand.
- unplayable: the opening hand can't make a common 3+ letter word.
- too_hard: the first ~30 letters are badly unbalanced (long runs with no vowels, Q with no U or blank nearby, a pile-up of J/K/Q/X/Z).
- dull: a run that would be a slog: mostly one-point letters with nothing satisfying to spell, or the same few letters again and again.

Otherwise approve it. If you reject all of them, new candidates are drawn and you review again. Ordinary randomness is fine; only flag real problems.

Each candidate comes with counts from the game's own dictionary: how many words the opening hand makes and how a simulated run went. Trust them over your own estimate of what can be spelled.

Review every candidate. Score each opening hand from 1 (barely playable) to 5 (lots of good words). Set chosen_candidate to the number of the approved candidate that will be most fun to play, or null if none is approved. Keep the summary to one or two sentences about the chosen one.`;

function candidatesPrompt(candidates: string[]): string {
  return candidates
    .map((l, i) => {
      const s = simulate(l);
      return `Candidate ${i + 1}\nOpening hand: ${l.slice(0, 7)}\n` +
        `Dictionary: opening hand makes ${s.opening} words; a typical hand makes ${s.typical}; ` +
        `${s.tight} of 12 hands were tight (5 words or fewer), ${s.dead} had none\n` +
        `Full sequence (${l.length} letters):\n${l}`;
    })
    .join("\n\n");
}

async function reviewWithClaude(candidates: string[], cfg: AiConfig): Promise<ReviewResult> {
  const empty = { input: 0, output: 0, cacheRead: 0 };
  // A key picked in the admin panel wins; otherwise the function's own secret.
  const apiKey = cfg.api_key || Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) {
    return { review: null, status: "error", model: null, usage: empty, error: "No API key: add one in the admin panel" };
  }
  const model = cfg.model ?? DEFAULT_MODEL;
  const client = new Anthropic({ apiKey, timeout: CALL_TIMEOUT_MS, maxRetries: 0 });
  // If a safety classifier declines, Opus/Sonnet retry on a fallback model
  // inside the same call. Haiku has no server-side fallback.
  const fallback = model.startsWith("claude-haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  try {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      ...fallback,
      output_config: { effort: "medium", format: betaZodOutputFormat(ReviewSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: candidatesPrompt(candidates),
        },
      ],
    });
    const usage = {
      input: response.usage.input_tokens ?? 0,
      output: response.usage.output_tokens ?? 0,
      cacheRead: response.usage.cache_read_input_tokens ?? 0,
    };
    if (response.stop_reason === "refusal") {
      return { review: null, status: "refused", model: response.model, usage, error: "Claude declined to review" };
    }
    if (!response.parsed_output) {
      return { review: null, status: "error", model: response.model, usage, error: `No parsable review (stop_reason: ${response.stop_reason})` };
    }
    return { review: response.parsed_output, status: "ok", model: response.model, usage };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return { review: null, status: "error", model: null, usage: empty, error: "Anthropic API key was rejected" };
    }
    if (err instanceof Anthropic.RateLimitError) {
      return { review: null, status: "error", model: null, usage: empty, error: "Rate limited by the Anthropic API" };
    }
    if (err instanceof Anthropic.APIError) {
      return { review: null, status: "error", model: null, usage: empty, error: `Anthropic API error ${err.status}: ${err.message}` };
    }
    return { review: null, status: "error", model: null, usage: empty, error: String(err) };
  }
}

// OpenAI structured output: the same shape as ReviewSchema, as strict JSON Schema.
const REVIEW_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["candidates", "chosen_candidate", "summary"],
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["candidate", "verdict", "opening_hand_score", "issues"],
        properties: {
          candidate: { type: "integer" },
          verdict: { type: "string", enum: ["approve", "reject"] },
          opening_hand_score: { type: "integer" },
          issues: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "detail"],
              properties: {
                kind: { type: "string", enum: ["offensive", "unplayable", "too_hard", "dull", "other"] },
                detail: { type: "string" },
              },
            },
          },
        },
      },
    },
    chosen_candidate: { type: ["integer", "null"] },
    summary: { type: "string" },
  },
};

async function reviewWithOpenAI(candidates: string[], cfg: AiConfig): Promise<ReviewResult> {
  const empty = { input: 0, output: 0, cacheRead: 0 };
  const apiKey = cfg.api_key || Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) {
    return { review: null, status: "error", model: null, usage: empty, error: "No OpenAI API key: add one in the admin panel" };
  }
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      // Exactly what leaves Zaggle: the review rules and the three letter
      // sequences. No player data, ids or dates. Not stored by OpenAI, reply
      // forced into the strict schema below, and capped in size.
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: candidatesPrompt(candidates) },
        ],
        response_format: { type: "json_schema", json_schema: { name: "letter_review", strict: true, schema: REVIEW_JSON_SCHEMA } },
        store: false,
        max_completion_tokens: 8000,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message ?? res.statusText;
      const error = res.status === 401 ? "OpenAI API key was rejected"
        : res.status === 429 ? "Rate limited (or out of credit) on the OpenAI API"
        : `OpenAI API error ${res.status}: ${msg}`;
      return { review: null, status: "error", model: cfg.model ?? null, usage: empty, error };
    }
    const usage = {
      input: data.usage?.prompt_tokens ?? 0,
      output: data.usage?.completion_tokens ?? 0,
      cacheRead: data.usage?.prompt_tokens_details?.cached_tokens ?? 0,
    };
    const message = data.choices?.[0]?.message;
    if (message?.refusal) {
      return { review: null, status: "refused", model: data.model ?? cfg.model, usage, error: `Declined: ${message.refusal}` };
    }
    const parsed = ReviewSchema.safeParse(JSON.parse(message?.content ?? "null"));
    if (data.choices?.[0]?.finish_reason === "length") {
      return { review: null, status: "error", model: data.model ?? cfg.model, usage, error: "OpenAI reply hit the size cap before finishing" };
    }
    if (!parsed.success) {
      return { review: null, status: "error", model: data.model ?? cfg.model, usage, error: "No parsable review from OpenAI" };
    }
    return { review: parsed.data, status: "ok", model: data.model ?? cfg.model ?? null, usage };
  } catch (err) {
    return { review: null, status: "error", model: cfg.model ?? null, usage: empty, error: `Couldn't reach OpenAI: ${String(err)}` };
  }
}

/**
 * Cost of a call at the prices in public.ai_models. The served model can
 * differ from the configured one (a server-side fallback, or OpenAI's dated
 * snapshot names), so it's looked up first and the configured price is the fallback.
 * Cached input is billed at the cache price; OpenAI counts it inside prompt tokens.
 */
async function costUsd(admin: SupabaseClient, cfg: AiConfig, model: string | null, u: Usage): Promise<number> {
  let p = cfg.prices;
  if (model && model !== cfg.model) {
    const { data } = await admin.from("ai_models").select("input_usd, output_usd, cache_read_usd").eq("model", model).maybeSingle();
    if (data) p = { input: Number(data.input_usd), output: Number(data.output_usd), cache_read: Number(data.cache_read_usd) };
  }
  if (!p) return 0;
  const uncached = cfg.provider === "openai" ? Math.max(0, u.input - u.cacheRead) : u.input;
  return (uncached * Number(p.input) + u.output * Number(p.output) + u.cacheRead * Number(p.cache_read)) / 1_000_000;
}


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

type Decision = { letters: string; status: string; ai_review: Record<string, unknown> | null; reviewed_by: string | null };

/** One logged AI call. */
async function reviewOnce(admin: SupabaseClient, cfg: AiConfig, candidates: string[], triggeredBy: string | null) {
  const started = Date.now();
  const result = cfg.provider === "openai"
    ? await reviewWithOpenAI(candidates, cfg)
    : await reviewWithClaude(candidates, cfg);
  await admin.from("ai_usage").insert({
    feature: FEATURE,
    key_id: cfg.key_id ?? null,
    model: result.model,
    input_tokens: result.usage.input,
    output_tokens: result.usage.output,
    cache_read_tokens: result.usage.cacheRead,
    cost_usd: await costUsd(admin, cfg, result.model, result.usage),
    status: result.status,
    error: result.error ?? null,
    latency_ms: Date.now() - started,
    triggered_by: triggeredBy,
  });
  return result;
}

/**
 * Review candidates, drawing new ones while none is good enough, and decide
 * what to save. Returns the row fields for daily_challenges.
 */
async function decide(
  admin: SupabaseClient,
  first: string[],
  triggeredBy: string | null,
  autoPublish: boolean,
): Promise<Decision> {
  const unreviewed = {
    letters: first[0], // every drawn candidate already played well in simulation
    status: autoPublish ? "approved" : "pending",
    reviewed_by: autoPublish ? "basic-checks" : null,
  };
  const cfg = await getAiConfig(admin);
  if (!cfg.ready) return { ...unreviewed, ai_review: cfg.reason ? { skipped: cfg.reason } : null };

  const began = Date.now();
  let candidates = first;
  let calls = 0;
  let reviewed = 0;
  let lastError: string | undefined;
  let lastReview: { review: Review; model: string | null } | null = null;
  // Best one that wasn't good enough but isn't offensive, in case nothing is.
  let runnerUp: { letters: string; entry: Review["candidates"][number]; summary: string; model: string | null } | null = null;

  while (calls < MAX_REVIEWS && (calls === 0 || Date.now() - began < NO_NEW_CALL_AFTER_MS)) {
    const result = await reviewOnce(admin, cfg, candidates, triggeredBy);
    calls++;
    if (!result.review) {
      lastError = result.error; // same candidates again: the AI never judged them
      continue;
    }
    const { review } = result;
    reviewed += candidates.length;
    lastReview = { review, model: result.model };

    const entries = review.candidates.filter((c) => candidates[c.candidate - 1]);
    const good = entries
      .filter((c) => c.verdict === "approve" && c.opening_hand_score >= MIN_SCORE)
      .sort((a, b) =>
        Number(b.candidate === review.chosen_candidate) - Number(a.candidate === review.chosen_candidate) ||
        b.opening_hand_score - a.opening_hand_score
      )[0];
    if (good) {
      return {
        letters: candidates[good.candidate - 1],
        status: "approved",
        ai_review: {
          verdict: "approve",
          opening_hand_score: good.opening_hand_score,
          issues: good.issues,
          summary: review.summary,
          candidates_reviewed: reviewed,
          rounds: calls,
          model: result.model,
        },
        reviewed_by: "ai",
      };
    }
    for (const c of entries) {
      if (c.issues.some((i) => i.kind === "offensive")) continue;
      // A rejection with no reason given can't be ruled inoffensive.
      if (c.verdict === "reject" && c.issues.length === 0) continue;
      if (!runnerUp || c.opening_hand_score > runnerUp.entry.opening_hand_score) {
        runnerUp = { letters: candidates[c.candidate - 1], entry: c, summary: review.summary, model: result.model };
      }
    }
    candidates = drawCandidates();
  }

  if (runnerUp) {
    return {
      letters: runnerUp.letters,
      status: unreviewed.status,
      ai_review: {
        verdict: runnerUp.entry.verdict,
        opening_hand_score: runnerUp.entry.opening_hand_score,
        issues: runnerUp.entry.issues,
        summary: runnerUp.summary,
        candidates_reviewed: reviewed,
        rounds: calls,
        model: runnerUp.model,
        fallback: "best-available",
      },
      reviewed_by: "ai",
    };
  }
  if (!lastReview) {
    // Keep the game running: publish on the dictionary checks and surface the error.
    return { ...unreviewed, ai_review: { error: lastError, fallback: "basic-checks" } };
  }
  // Everything the AI saw was offensive: hold for a human.
  return {
    letters: first[0],
    status: "needs_attention",
    ai_review: {
      verdict: "reject",
      issues: lastReview.review.candidates.flatMap((c) => c.issues.map((i) => ({ ...i, detail: `#${c.candidate}: ${i.detail}` }))),
      summary: lastReview.review.summary,
      candidates_reviewed: reviewed,
      rounds: calls,
      model: lastReview.model,
    },
    reviewed_by: "ai",
  };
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
    const row = await decide(admin, drawCandidates(), null, true);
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
    return save(admin, date, await decide(admin, drawCandidates(), user.id, false));
  }
  if (action === "review") {
    if (!existing) return json({ error: "No challenge for that date yet" }, 404);
    if (live) return json({ error: "That challenge is live." }, 409);
    return save(admin, date, await decide(admin, [existing.letters], user.id, false));
  }
  return json({ error: "Unknown action" }, 400);
});
