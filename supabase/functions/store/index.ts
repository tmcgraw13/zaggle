// Limited-edition character store.
//
// The app never decides that something was paid for. It sends a transaction ID
// and this function asks Apple, Google or Stripe directly, then records the
// result through service-role database functions (which enforce the supply).
//
// Signed-in players, POST { action, ... }:
//   reserve       { character, provider: "apple" | "google" }   hold it, then open the store sheet
//   checkout      { character }                                 hold it, return a Stripe Checkout URL (web)
//   confirm       { session_id }                                back from Stripe Checkout
//   verify_apple  { transaction_id }                            after a purchase or restore
//   verify_google { purchase_token, product_id }                after a purchase or restore
//   cancel        {}                                            drop the current hold
//
// Store notifications (refunds, late payments), no sign-in:
//   POST /store/webhook/stripe | apple | google
// Their contents aren't trusted: only the ID is used, to look the payment up
// at the store again. A forged call can't grant or remove anything.
import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeJwt, importPKCS8, SignJWT } from "npm:jose@5";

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

/** An error whose message is safe to show the player. */
class StoreError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

const env = (k: string) => Deno.env.get(k) ?? "";
const BUNDLE_ID = env("APP_BUNDLE_ID") || "com.tek19.zaggle";
const SITE_URL = (env("SITE_URL") || "http://localhost:3000").replace(/\/$/, "");
const NATIVE_HOLD_MINUTES = 10;
// Stripe won't expire a Checkout session in under 30 minutes. The hold outlives it.
const STRIPE_SESSION_SECONDS = 31 * 60;
const STRIPE_HOLD_MINUTES = 33;

const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

// ------------------------------------------------------------ database
async function reserve(userId: string, character: string, provider: string, minutes: number): Promise<string> {
  const { data, error } = await admin
    .rpc("reserve_limited_character", { p_user: userId, p_character: character, p_provider: provider, p_minutes: minutes })
    .single<{ result: string; purchase_id: string | null }>();
  if (error) throw error;
  if (data.result !== "reserved") throw new StoreError(data.result, 409);
  return data.purchase_id!;
}

async function complete(userId: string, character: string, provider: string, ref: string, isTest: boolean): Promise<string> {
  const { data, error } = await admin.rpc("complete_character_purchase", {
    p_user: userId, p_character: character, p_provider: provider, p_store_ref: ref, p_is_test: isTest,
  });
  if (error) throw error;
  return data as string;
}

async function voidPurchase(provider: string, ref: string) {
  const { error } = await admin.rpc("void_character_purchase", { p_provider: provider, p_store_ref: ref });
  if (error) throw error;
}

async function characterForProduct(productId: string): Promise<string> {
  const { data, error } = await admin.from("limited_characters").select("id").eq("product_id", productId).maybeSingle();
  if (error) throw error;
  if (!data) throw new StoreError("not_found", 404);
  return data.id;
}

/**
 * App purchases carry the Zaggle account that started them. A different
 * account may only claim one whose original account was deleted.
 */
async function assertBuyer(provider: string, ref: string, buyer: string | undefined, userId: string) {
  if (!buyer || buyer.toLowerCase() === userId) return;
  const { data, error } = await admin.from("character_purchases")
    .select("user_id").eq("provider", provider).eq("store_ref", ref).maybeSingle();
  if (error) throw error;
  if (!data || (data.user_id !== null && data.user_id !== userId)) throw new StoreError("other_account", 409);
}

// ------------------------------------------------------------ Stripe
async function stripe(method: string, path: string, params?: Record<string, string>, idempotencyKey?: string) {
  const key = env("STRIPE_SECRET_KEY");
  if (!key) throw new StoreError("not_configured", 503);
  const query = method === "GET" && params ? `?${new URLSearchParams(params)}` : "";
  const res = await fetch(`https://api.stripe.com/v1/${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? new URLSearchParams(params) : undefined,
  });
  const body = await res.json();
  if (!res.ok) {
    if (res.status === 404) throw new StoreError("not_found", 404);
    throw new Error(`Stripe ${method} ${path.split("/")[0]}: ${res.status} ${body?.error?.message}`);
  }
  return body;
}

async function stripeCheckout(userId: string, character: string) {
  if (!env("STRIPE_SECRET_KEY")) throw new StoreError("not_configured", 503);
  await expireOpenCheckout(userId);
  const purchaseId = await reserve(userId, character, "stripe", STRIPE_HOLD_MINUTES);
  try {
    const { data: c, error } = await admin.from("limited_characters").select("name, price_cents").eq("id", character).single();
    if (error) throw error;
    const session = await stripe("POST", "checkout/sessions", {
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(c.price_cents),
      "line_items[0][price_data][product_data][name]": `Zaggle character: ${c.name}`,
      "metadata[app]": "zaggle",
      "metadata[user_id]": userId,
      "metadata[character]": character,
      expires_at: String(Math.floor(Date.now() / 1000) + STRIPE_SESSION_SECONDS),
      success_url: `${SITE_URL}/characters?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE_URL}/characters?cancelled=1`,
    }, purchaseId);
    const { error: saveError } = await admin.from("character_purchases").update({ checkout_ref: session.id }).eq("id", purchaseId);
    if (saveError) throw saveError;
    return session.url as string;
  } catch (e) {
    await admin.from("character_purchases").update({ status: "released" }).eq("id", purchaseId).eq("status", "reserved");
    throw e;
  }
}

/** Closes the player's unpaid Checkout page, so a dropped hold can't be paid for later. */
async function expireOpenCheckout(userId: string) {
  const { data } = await admin.from("character_purchases").select("checkout_ref")
    .eq("user_id", userId).eq("status", "reserved").not("checkout_ref", "is", null);
  for (const row of data ?? []) {
    try {
      await stripe("POST", `checkout/sessions/${row.checkout_ref}/expire`, {});
    } catch (e) {
      // Already paid or expired. If it was paid, `settleStripe` still handles it.
      console.warn("Couldn't expire checkout:", (e as Error).message);
    }
  }
}

async function settleStripe(sessionId: string, expectedUser?: string): Promise<{ status: string; character?: string }> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new StoreError("not_found", 404);
  const s = await stripe("GET", `checkout/sessions/${sessionId}`, { "expand[]": "payment_intent.latest_charge" });
  const { app, user_id: userId, character } = s.metadata ?? {};
  if (app !== "zaggle") throw new StoreError("not_found", 404);
  if (expectedUser && userId !== expectedUser) throw new StoreError("other_account", 409);
  if (s.payment_status !== "paid") return { status: "unpaid", character };

  const ref = s.payment_intent.id as string;
  let status: string;
  if (s.payment_intent.latest_charge?.refunded) {
    await voidPurchase("stripe", ref);
    return { status: "refunded", character };
  }
  try {
    status = await complete(userId, character, "stripe", ref, !s.livemode);
  } catch (e) {
    // The account was deleted while the payment page was open.
    if ((e as { code?: string }).code !== "23503") throw e;
    status = "conflict";
  }
  if (status === "conflict") {
    await stripe("POST", "refunds", { payment_intent: ref }, `refund-${ref}`);
    await voidPurchase("stripe", ref);
    status = "sold_refunded";
  }
  return { status, character };
}

async function stripeWebhook(event: { type?: string; data?: { object?: Record<string, string> } }) {
  const id = event.data?.object?.id ?? "";
  if (event.type === "checkout.session.completed") {
    await settleStripe(id);
  } else if (event.type === "charge.refunded" && /^ch_\w+$/.test(id)) {
    const charge = await stripe("GET", `charges/${id}`);
    if (charge.refunded) await voidPurchase("stripe", charge.payment_intent);
  } else if (event.type === "charge.dispute.closed" && /^(dp|du)_\w+$/.test(id)) {
    const dispute = await stripe("GET", `disputes/${id}`);
    if (dispute.status === "lost") await voidPurchase("stripe", dispute.payment_intent);
  }
}

// ------------------------------------------------------------ Apple
interface AppleTransaction {
  bundleId: string;
  productId: string;
  originalTransactionId: string;
  environment: string;
  appAccountToken?: string;
  revocationDate?: number;
}

async function appleTransaction(transactionId: string): Promise<AppleTransaction> {
  if (!/^\d{1,30}$/.test(transactionId)) throw new StoreError("not_found", 404);
  const [key, kid, issuer] = [env("APPLE_IAP_KEY"), env("APPLE_IAP_KEY_ID"), env("APPLE_IAP_ISSUER_ID")];
  if (!key || !kid || !issuer) throw new StoreError("not_configured", 503);
  const token = await new SignJWT({ bid: BUNDLE_ID })
    .setProtectedHeader({ alg: "ES256", kid, typ: "JWT" })
    .setIssuer(issuer).setAudience("appstoreconnect-v1").setIssuedAt().setExpirationTime("5m")
    .sign(await importPKCS8(key.replace(/\\n/g, "\n"), "ES256"));

  // Apple's guidance: try production first, then the sandbox.
  for (const host of ["api.storekit.itunes.apple.com", "api.storekit-sandbox.itunes.apple.com"]) {
    const res = await fetch(`https://${host}/inApps/v1/transactions/${transactionId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      // Read straight from Apple over TLS, so the JWS signature adds nothing here.
      const t = decodeJwt((await res.json()).signedTransactionInfo) as unknown as AppleTransaction;
      if (t.bundleId !== BUNDLE_ID) throw new StoreError("not_found", 404);
      return t;
    }
    if (res.status !== 404) throw new Error(`Apple transaction lookup: ${res.status} ${await res.text()}`);
  }
  throw new StoreError("not_found", 404);
}

async function verifyApple(userId: string, transactionId: string) {
  const t = await appleTransaction(transactionId);
  const character = await characterForProduct(t.productId);
  if (t.revocationDate) {
    await voidPurchase("apple", t.originalTransactionId);
    return { status: "refunded", character };
  }
  await assertBuyer("apple", t.originalTransactionId, t.appAccountToken, userId);
  // On "conflict" the money can only be returned by Apple; the app explains how.
  const status = await complete(userId, character, "apple", t.originalTransactionId, t.environment !== "Production");
  return { status, character };
}

async function appleWebhook(body: { signedPayload?: string }) {
  const payload = decodeJwt(body.signedPayload ?? "") as { data?: { signedTransactionInfo?: string } };
  if (!payload.data?.signedTransactionInfo) return; // e.g. Apple's TEST notification
  const { transactionId } = decodeJwt(payload.data.signedTransactionInfo) as { transactionId?: string };
  const t = await appleTransaction(String(transactionId));
  if (t.revocationDate) await voidPurchase("apple", t.originalTransactionId);
}

// ------------------------------------------------------------ Google
async function google(method: string, path: string) {
  const raw = env("GOOGLE_PLAY_SERVICE_ACCOUNT");
  if (!raw) throw new StoreError("not_configured", 503);
  const account = JSON.parse(raw);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/androidpublisher" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email).setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt().setExpirationTime("5m")
    .sign(await importPKCS8(account.private_key, "RS256"));
  const auth = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!auth.ok) throw new Error(`Google sign-in: ${auth.status}`);
  const { access_token } = await auth.json();
  const res = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${BUNDLE_ID}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (res.status === 400 || res.status === 404 || res.status === 410) throw new StoreError("not_found", 404);
  if (!res.ok) throw new Error(`Google Play ${method}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

async function verifyGoogle(userId: string, purchaseToken: string, productId: string) {
  const character = await characterForProduct(productId);
  const path = `purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
  const p = await google("GET", path);
  if (p.purchaseState === 2) return { status: "pending", character };
  if (p.purchaseState === 1) {
    await voidPurchase("google", purchaseToken);
    return { status: "refunded", character };
  }
  await assertBuyer("google", purchaseToken, p.obfuscatedExternalAccountId, userId);
  let status = await complete(userId, character, "google", purchaseToken, p.purchaseType === 0);
  if (status === "conflict") {
    await google("POST", `orders/${encodeURIComponent(p.orderId)}:refund?revoke=true`);
    await voidPurchase("google", purchaseToken);
    status = "sold_refunded";
  } else if (status === "paid" && p.acknowledgementState === 0) {
    // Google refunds purchases that aren't acknowledged within 3 days.
    await google("POST", `${path}:acknowledge`);
  }
  return { status, character };
}

async function googleWebhook(body: { message?: { data?: string } }) {
  const note = JSON.parse(atob(body.message?.data ?? "e30="));
  const voided = note.voidedPurchaseNotification?.purchaseToken;
  if (!voided) return;
  let page = "";
  do {
    const list = await google("GET", `purchases/voidedpurchases?maxResults=1000${page ? `&token=${encodeURIComponent(page)}` : ""}`);
    if ((list.voidedPurchases ?? []).some((v: { purchaseToken: string }) => v.purchaseToken === voided)) {
      await voidPurchase("google", voided);
      return;
    }
    page = list.tokenPagination?.nextPageToken ?? "";
  } while (page);
}

// ------------------------------------------------------------ requests
async function handlePlayer(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new StoreError("not_signed_in", 401);
  const { data: { user } } = await admin.auth.getUser(authHeader.replace(/^Bearer\s+/i, ""));
  if (!user) throw new StoreError("not_signed_in", 401);

  const body = await req.json().catch(() => ({}));
  const str = (k: string) => {
    if (typeof body[k] !== "string" || !body[k] || body[k].length > 2000) throw new StoreError("bad_request");
    return body[k] as string;
  };
  switch (body.action) {
    case "reserve": {
      const provider = str("provider");
      if (provider !== "apple" && provider !== "google") throw new StoreError("bad_request");
      // Don't let anyone pay for something this server couldn't verify.
      if (!env(provider === "apple" ? "APPLE_IAP_KEY" : "GOOGLE_PLAY_SERVICE_ACCOUNT")) {
        throw new StoreError("not_configured", 503);
      }
      await expireOpenCheckout(user.id);
      await reserve(user.id, str("character"), provider, NATIVE_HOLD_MINUTES);
      return { status: "reserved" };
    }
    case "checkout":
      return { url: await stripeCheckout(user.id, str("character")) };
    case "confirm":
      return await settleStripe(str("session_id"), user.id);
    case "verify_apple":
      return await verifyApple(user.id, str("transaction_id"));
    case "verify_google":
      return await verifyGoogle(user.id, str("purchase_token"), str("product_id"));
    case "cancel": {
      await expireOpenCheckout(user.id);
      const { error } = await admin.from("character_purchases").update({ status: "released" })
        .eq("user_id", user.id).eq("status", "reserved");
      if (error) throw error;
      return { status: "released" };
    }
    default:
      throw new StoreError("bad_request");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const hook = new URL(req.url).pathname.match(/\/webhook\/(stripe|apple|google)$/)?.[1];
  try {
    if (!hook) return json(await handlePlayer(req));
    const body = await req.json().catch(() => ({}));
    if (hook === "stripe") await stripeWebhook(body);
    else if (hook === "apple") await appleWebhook(body);
    else await googleWebhook(body);
    return json({ received: true });
  } catch (e) {
    if (e instanceof StoreError) {
      // Nothing of ours: accept it so the store stops retrying.
      if (hook && e.code !== "not_configured") return json({ received: true });
      return json({ error: e.code }, e.status);
    }
    console.error("store failed:", e);
    return json({ error: "server_error" }, 500);
  }
});
