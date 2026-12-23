// Admin-only: check that an Anthropic or OpenAI key works and see what it can use.
//
// POST { action: "test", key_id: "<uuid>" }    check the key works
// POST { action: "models", key_id: "<uuid>" }  chat models the key can use (for the admin's model picker)
// POST { action: "secrets" }                   which providers have a function secret set (last 4 characters and last test only)
//
// "test" and "models" also take { provider: "openai" | "anthropic" } instead of key_id,
// for the function secrets (OPENAI_API_KEY / ANTHROPIC_API_KEY).
//
// Uses each provider's Models API (no tokens are billed) and records the result on the
// key row (or in ai_secret_checks for a function secret) so the admin panel can show a green/red status.
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.24.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Provider = "anthropic" | "openai";
const SECRET_NAME: Record<Provider, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" };
const keyHint = (key: string) => `…${key.slice(-4)}`;
const isProvider = (v: unknown): v is Provider => v === "anthropic" || v === "openai";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: adminRow } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!adminRow) return json({ error: "Admins only" }, 403);

  const body = await req.json().catch(() => ({}));
  if (body.action === "secrets") {
    const { data: checks, error } = await admin
      .from("ai_secret_checks")
      .select("provider, key_hint, last_checked_at, last_check_ok, last_check_note");
    if (error) console.error("Couldn't read secret checks:", error.message);
    const secrets = (["anthropic", "openai"] as Provider[]).flatMap((provider) => {
      const value = Deno.env.get(SECRET_NAME[provider]);
      if (!value) return [];
      const key_hint = keyHint(value);
      // A result for a different key (the secret was replaced since) doesn't count.
      const check = checks?.find((c) => c.provider === provider && c.key_hint === key_hint);
      return [{
        provider,
        key_hint,
        last_checked_at: check?.last_checked_at ?? null,
        last_check_ok: check?.last_check_ok ?? null,
        last_check_note: check?.last_check_note ?? null,
      }];
    });
    return json({ secrets });
  }
  const fromSecret = body.key_id === undefined && isProvider(body.provider);
  if ((body.action !== "test" && body.action !== "models") || (!fromSecret && typeof body.key_id !== "string")) {
    return json({ error: "Expected { action: 'test' | 'models', key_id | provider } or { action: 'secrets' }" }, 400);
  }

  let provider: Provider;
  let apiKey: string;
  if (fromSecret) {
    provider = body.provider;
    apiKey = Deno.env.get(SECRET_NAME[provider]) ?? "";
    if (!apiKey) return json({ error: `${SECRET_NAME[provider]} isn't set` }, 404);
  } else {
    const { data: stored, error } = await admin.rpc("get_ai_key", { p_key_id: body.key_id });
    if (error || !stored) return json({ error: "Key not found" }, 404);
    const { data: keyRow } = await admin.from("ai_keys").select("provider").eq("id", body.key_id).maybeSingle();
    provider = keyRow?.provider === "openai" ? "openai" : "anthropic";
    apiKey = stored as string;
  }

  if (body.action === "models") {
    const models = provider === "openai" ? await openAIChatModels(apiKey) : await anthropicModels(apiKey);
    return models ? json({ models }) : json({ error: "Couldn't list models with this key" }, 502);
  }
  const { ok, note } = provider === "openai" ? await testOpenAI(apiKey) : await testAnthropic(apiKey);
  const result = { last_checked_at: new Date().toISOString(), last_check_ok: ok, last_check_note: note };
  // Function secrets have no ai_keys row, so their result is kept per provider.
  const { error: saveError } = fromSecret
    ? await admin.from("ai_secret_checks").upsert({ provider, key_hint: keyHint(apiKey), ...result })
    : await admin.from("ai_keys").update(result).eq("id", body.key_id);
  if (saveError) console.error("Couldn't save the test result:", saveError.message);
  return json({ ok, note });
});

async function testAnthropic(apiKey: string): Promise<{ ok: boolean; note: string }> {
  try {
    const client = new Anthropic({ apiKey, maxRetries: 0 });
    const model = await client.models.retrieve("claude-opus-5-5");
    return { ok: true, note: `Works · ${model.display_name} available` };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { ok: false, note: "Rejected: invalid or revoked key" };
    if (err instanceof Anthropic.PermissionDeniedError) return { ok: false, note: "Key lacks permission for this model" };
    if (err instanceof Anthropic.RateLimitError) return { ok: false, note: "Rate limited; try again shortly" };
    if (err instanceof Anthropic.APIError) return { ok: false, note: `Anthropic API error ${err.status}` };
    return { ok: false, note: "Couldn't reach the Anthropic API" };
  }
}

async function testOpenAI(apiKey: string): Promise<{ ok: boolean; note: string }> {
  try {
    const res = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${apiKey}` } });
    if (res.ok) {
      const data = (await res.json()) as { data?: unknown[] };
      return { ok: true, note: `Works · ${data.data?.length ?? 0} models available` };
    }
    if (res.status === 401) return { ok: false, note: "Rejected: invalid or revoked key" };
    if (res.status === 403) return { ok: false, note: "Key lacks permission (check its project and scopes)" };
    if (res.status === 429) return { ok: false, note: "Rate limited; try again shortly" };
    return { ok: false, note: `OpenAI API error ${res.status}` };
  } catch {
    return { ok: false, note: "Couldn't reach the OpenAI API" };
  }
}

// Model IDs that aren't for text chat (audio, images, embeddings, ...).
const NOT_CHAT = /(audio|tts|transcribe|whisper|realtime|image|embedding|moderation|search|live|translate|codex|healthcare|dall-e|davinci|babbage)/;

async function openAIChatModels(apiKey: string): Promise<string[] | null> {
  const res = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${apiKey}` } });
  if (!res.ok) return null;
  const data = (await res.json()) as { data: { id: string }[] };
  return data.data
    .map((m) => m.id)
    // Skip dated snapshots (gpt-x-2025-01-01) when the undated alias exists; keep the list short.
    .filter((id) => !NOT_CHAT.test(id) && !/-\d{4}-\d{2}-\d{2}$/.test(id))
    .sort()
    .reverse();
}

async function anthropicModels(apiKey: string): Promise<string[] | null> {
  try {
    const client = new Anthropic({ apiKey, maxRetries: 0 });
    const page = await client.models.list({ limit: 100 });
    return page.data.map((m) => m.id);
  } catch {
    return null;
  }
}
