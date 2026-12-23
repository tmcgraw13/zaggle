// Deletes the calling player's account.
//
// Apple requires apps that create accounts to offer in-app account deletion
// (App Store Review Guideline 5.1.1(v)); Google Play has the same rule.
// Deleting the auth user cascades to public.profiles and anything else keyed
// on auth.users(id).
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Identify the caller from their own token, never from the request body.
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await asUser.auth.getUser();
  if (userError || !user) return json({ error: "Not signed in" }, 401);

  const admin = createClient(url, serviceKey);
  // Looked up first: deleting the user also deletes these rows.
  const { data: avatars, error: avatarsError } = await admin
    .from("avatar_requests").select("file").eq("user_id", user.id).not("file", "is", null);
  if (avatarsError) {
    console.error("delete-account: couldn't list avatars:", avatarsError);
    return json({ error: "Failed to delete account" }, 500);
  }
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("delete-account failed:", error);
    return json({ error: "Failed to delete account" }, 500);
  }

  if (avatars.length) {
    const { error: fileError } = await admin.storage.from("avatars").remove(avatars.map((a) => a.file));
    if (fileError) console.error("delete-account: couldn't remove avatar files:", avatars, fileError);
  }

  return json({ deleted: true }, 200);
});
