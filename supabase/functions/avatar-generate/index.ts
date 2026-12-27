// Admin-only: draw a custom avatar in the style of the built-in characters.
//
// POST { action: "draft", idea, request_id? }     draw a new one
// POST { action: "draft", from_id, change }       redraw a draft with a change
// POST { action: "check", id }                    the AI looks at the result and fixes what's wrong
//
// Each returns { draft }. Drawing well takes a few looks, so the dashboard keeps
// calling "check" until draft.checked. They are separate calls so each one fits
// in a function's time limit.
//
// A new avatar starts from the closest existing character (character_examples.ts)
// and the AI sends only what's different; checks and changes are small edits too.
// The AI writes drawing instructions, never code, and _shared/pixelart.ts draws
// them. Only the description is sent: nothing about the player who asked.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { type AiConfig, costUsd, getAiConfig } from "../_shared/review.ts";
import { applyEdit, type Drawing, type Frame, render, styleProblems, toGif, toSheet, toText } from "../_shared/pixelart.ts";
import { EXAMPLES } from "../_shared/character_examples.ts";
import {
  BLIND_PROMPT, BLIND_SCHEMA, type BlindLook, changePrompt, checkPrompt, drawPrompt, JUDGE_PROMPT, JUDGE_SCHEMA,
  type Reply, REPLY_SCHEMA, SYSTEM_PROMPT, type Verdict,
} from "./prompt.ts";

const FEATURE = "avatar_generation";
const MAX_CHECKS = 4; // looks at one draft
const CALLS_PER_DAY = 1000; // drawing 3 drafts takes up to 39
// A check makes up to three calls, and a request may take 150 seconds.
const REQUEST_MS = 145_000;
const CALL_TIMEOUT_MS = 115_000;
const GLANCE_TIMEOUT_MS = 15_000;
const COLUMNS = "id, request_id, idea, change, name, story, gif, checked, reviews, created_at";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Content = ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
const image = (png: Uint8Array) => ({ type: "image_url" as const, image_url: { url: `data:image/png;base64,${encodeBase64(png)}` } });

interface Role { system: string; schema: unknown; effort: string; timeout: number }
const ARTIST: Role = { system: SYSTEM_PROMPT, schema: REPLY_SCHEMA, effort: "high", timeout: CALL_TIMEOUT_MS }; // "xhigh" looks no better and is far slower
const STRANGER: Role = { system: BLIND_PROMPT, schema: BLIND_SCHEMA, effort: "low", timeout: GLANCE_TIMEOUT_MS };
const JUDGE: Role = { system: JUDGE_PROMPT, schema: JUDGE_SCHEMA, effort: "low", timeout: GLANCE_TIMEOUT_MS };

// deno-lint-ignore no-explicit-any
async function askAi<T>(admin: any, cfg: AiConfig, userId: string, as: Role, content: Content): Promise<T> {
  const started = Date.now();
  const usage = { input: 0, output: 0, cacheRead: 0 };
  let model: string | null = cfg.model ?? null;
  let status: "ok" | "refused" | "error" = "error";
  let error: string | null = null;
  let reply: T | null = null;
  try {
    const apiKey = cfg.api_key || Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) throw new Error("No OpenAI API key: add one in AI keys");
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(as.timeout),
      body: JSON.stringify({
        model: cfg.model,
        reasoning_effort: as.effort,
        messages: [{ role: "system", content: as.system }, { role: "user", content }],
        response_format: { type: "json_schema", json_schema: { name: "avatar", strict: true, schema: as.schema } },
        store: false,
        max_completion_tokens: 40000,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        res.status === 401 ? "OpenAI API key was rejected"
          : res.status === 429 ? "Rate limited (or out of credit) on the OpenAI API"
          : `OpenAI API error ${res.status}: ${data?.error?.message ?? res.statusText}`,
      );
    }
    model = data.model ?? model;
    usage.input = data.usage?.prompt_tokens ?? 0;
    usage.output = data.usage?.completion_tokens ?? 0;
    usage.cacheRead = data.usage?.prompt_tokens_details?.cached_tokens ?? 0;
    const choice = data.choices?.[0];
    if (choice?.message?.refusal) {
      status = "refused";
      throw new Error(`The AI declined: ${choice.message.refusal}`);
    }
    if (choice?.finish_reason === "length") throw new Error("The drawing was too long to finish. Try again.");
    reply = JSON.parse(choice?.message?.content ?? "") as T;
    status = "ok";
  } catch (e) {
    const err = e as Error;
    error = err.name === "TimeoutError" ? "The AI took too long. Try again."
      : err instanceof SyntaxError ? "The AI's reply couldn't be read. Try again."
      : err.message;
  }
  const { error: logError } = await admin.from("ai_usage").insert({
    feature: FEATURE,
    key_id: cfg.key_id ?? null,
    model,
    input_tokens: usage.input,
    output_tokens: usage.output,
    cache_read_tokens: usage.cacheRead,
    cost_usd: await costUsd(admin, cfg, model, usage),
    status,
    error,
    latency_ms: Date.now() - started,
    triggered_by: userId,
  });
  if (logError) console.error("Couldn't log AI usage:", logError.message);
  if (!reply) throw new Error(error ?? "Something went wrong");
  return reply;
}

/** Draws it and lists what's wrong with it. */
function inspect(drawing: Drawing) {
  const { frames, problems } = render(drawing);
  return { frames, problems: [...problems.slice(0, 20), ...styleProblems(frames)] };
}
const gifOf = (frames: Frame[]) => encodeBase64(toGif(frames));
/** One picture of each moment: repeats only make the sheet harder to read. */
function moments(frames: Frame[], most = 16): Frame[] {
  const seen = new Set<string>();
  const different = frames.filter((f) => !seen.has(f.grid.join()) && seen.add(f.grid.join()));
  if (different.length <= most) return different;
  return Array.from({ length: most }, (_, i) => different[Math.floor((i * different.length) / most)]);
}
/** Every existing character at rest, to show the style. */
const castSheet = () =>
  toSheet(EXAMPLES.map((e) => render({ ...e.drawing, frames: e.drawing.frames.slice(0, 1) }).frames[0]), 6, 5);
const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 300) : "");

Deno.serve(async (req) => {
  const started = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: adminRow } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!adminRow) return json({ error: "Admins only" }, 403);

  const body = await req.json().catch(() => ({}));
  if (body.action !== "draft" && body.action !== "check") return json({ error: "Expected action 'draft' or 'check'" }, 400);

  const cfg = await getAiConfig(admin, FEATURE);
  if (!cfg.ready) return json({ error: cfg.reason ?? "Custom avatar drawing is off in AI features" }, 409);
  if (cfg.provider !== "openai") return json({ error: "Custom avatar drawing needs an OpenAI model. Choose one in AI features." }, 409);
  const { count } = await admin.from("ai_usage").select("id", { count: "exact", head: true })
    .eq("feature", FEATURE).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= CALLS_PER_DAY) return json({ error: "That's the limit for today. Try again tomorrow." }, 429);

  try {
    if (body.action === "check") {
      const { data: draft } = await admin.from("avatar_drafts").select("*").eq("id", String(body.id ?? "")).maybeSingle();
      if (!draft) return json({ error: "That draft is gone" }, 404);
      const drawing = draft.drawing as Drawing;
      const reviews = draft.reviews as { faults: string[]; fixed: boolean }[];
      const last = reviews.at(-1);
      const before = inspect(drawing);
      const looksWorse = async (old: Frame[], fixed: Frame[]) => {
        const left = REQUEST_MS - (Date.now() - started);
        if (left < 5000) return false;
        const oldFirst = Math.random() < 0.5; // it shouldn't learn which one is newer
        const sheets = [image(await toSheet(moments(old, 8))), image(await toSheet(moments(fixed, 8)))];
        const verdict = await askAi<Verdict>(admin, cfg, user.id, { ...JUDGE, timeout: Math.min(JUDGE.timeout, left) }, [
          { type: "text", text: `Description: ${draft.idea}${draft.change ? `\nIt should also have this change: ${draft.change}` : ""}` },
          ...(oldFirst ? sheets : sheets.reverse()),
        ]).catch(() => null);
        return verdict?.better === (oldFirst ? "A" : "B");
      };
      const closeUp = image(await toSheet(before.frames.slice(0, 1), 1, 14));
      // Only a second opinion: the check goes ahead without it.
      const blind = await askAi<BlindLook>(admin, cfg, user.id, STRANGER, [closeUp]).catch(() => null);
      const reply = await askAi<Reply>(admin, cfg, user.id, ARTIST, [
        {
          type: "text",
          text: checkPrompt({
            idea: draft.idea,
            change: draft.change,
            drawing: JSON.stringify(drawing),
            grid: toText(drawing, before.frames[0].grid),
            problems: before.problems,
            failed: last && !last.fixed ? last.faults : [],
            fixed: reviews.filter((v) => v.fixed).flatMap((v) => v.faults).slice(-8),
            blind,
          }),
        },
        closeUp,
        image(await toSheet(moments(before.frames))),
        image(await castSheet()),
      ]);
      const update: Record<string, unknown> = {};
      if (reply.palette.length || reply.parts.length || reply.frames.length) {
        const fixed = applyEdit(drawing, reply);
        const after = inspect(fixed);
        // Never swap a clean drawing for one with more wrong with it, or one that looks worse.
        if (after.problems.length <= before.problems.length && !(await looksWorse(before.frames, after.frames))) Object.assign(update, { drawing: fixed, gif: gifOf(after.frames) });
      }
      const faults = reply.faults.slice(0, 6).map((f) => f.slice(0, 300));
      update.reviews = [...reviews, { faults, fixed: "drawing" in update }];
      // It sometimes says it's done and lists faults anyway: then it isn't.
      update.checked = (reply.done && faults.length === 0) || reviews.length + 1 >= MAX_CHECKS
        || (last?.fixed === false && !("drawing" in update)); // two failed attempts in a row: this is as good as it gets
      const { data, error } = await admin.from("avatar_drafts").update(update).eq("id", draft.id).select(COLUMNS).single();
      if (error) throw error;
      return json({ draft: data });
    }

    let idea = text(body.idea);
    let requestId: string | null = typeof body.request_id === "string" ? body.request_id : null;
    let change: string | null = null;
    let start: Drawing | undefined;
    let content: Content;
    if (body.from_id) {
      const { data: from } = await admin.from("avatar_drafts").select("*").eq("id", String(body.from_id)).maybeSingle();
      if (!from) return json({ error: "That draft is gone" }, 404);
      change = text(body.change);
      if (change.length < 3) return json({ error: "Say what to change" }, 400);
      idea = from.idea;
      requestId = from.request_id;
      start = from.drawing as Drawing;
      content = [
        { type: "text", text: changePrompt(idea, change, JSON.stringify({ name: from.name, story: from.story, ...start })) },
        image(await toSheet(moments(render(start).frames))),
      ];
    } else {
      if (idea.length < 3) return json({ error: "Describe the avatar first" }, 400);
      content = [{ type: "text", text: drawPrompt(idea) }, image(await castSheet())];
    }
    const reply = await askAi<Reply>(admin, cfg, user.id, ARTIST, content);
    start ??= EXAMPLES.find((e) => e.name === reply.base)?.drawing;
    const drawing = start ? applyEdit(start, reply) : { palette: reply.palette, parts: reply.parts, frames: reply.frames };
    const { frames } = inspect(drawing);
    if (!frames.some((f) => f.grid.some(Boolean))) throw new Error("The drawing came out empty. Try again.");
    const { data, error } = await admin.from("avatar_drafts").insert({
      request_id: requestId,
      idea,
      change,
      name: reply.name.trim().slice(0, 30) || "Custom avatar",
      story: reply.story.trim().slice(0, 300),
      drawing,
      gif: gifOf(frames),
      created_by: user.id,
    }).select(COLUMNS).single();
    if (error) throw error;
    return json({ draft: data, concern: reply.concern.trim() || null });
  } catch (e) {
    console.error("avatar-generate:", (e as Error).message);
    return json({ error: (e as Error).message }, 502);
  }
});
