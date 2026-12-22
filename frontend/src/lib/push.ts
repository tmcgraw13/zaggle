"use client";

// Push notifications in the iOS / Android app (Capacitor). The device token
// goes to Supabase (register_push_token); the notify Edge Function sends the
// daily reminder and friend nudges. Nothing happens on the web.
import { Capacitor } from "@capacitor/core";
import { getSupabase } from "./supabase";

export type PushState = "unsupported" | "prompt" | "granted" | "denied";

const native = () => Capacitor.isNativePlatform();

async function plugin() {
  return (await import("@capacitor/push-notifications")).PushNotifications;
}

export async function pushState(): Promise<PushState> {
  if (!native()) return "unsupported";
  const { receive } = await (await plugin()).checkPermissions();
  return receive === "granted" ? "granted" : receive === "denied" ? "denied" : "prompt";
}

let listening = false;
const TOKEN_KEY = "zaggle:push-token";

/** Before signing out: stop this device getting the old account's notifications. */
export async function forgetThisDevice(): Promise<void> {
  const token = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
  if (!token) return;
  await getSupabase().rpc("unregister_push_token", { p_token: token });
  localStorage.removeItem(TOKEN_KEY);
}

/** Listen for the token and for taps (opens the screen the notification points to). */
async function listen() {
  if (listening) return;
  listening = true;
  const push = await plugin();
  await push.addListener("registration", async ({ value }) => {
    localStorage.setItem(TOKEN_KEY, value);
    const platform = Capacitor.getPlatform() as "ios" | "android";
    await getSupabase().rpc("register_push_token", {
      p_token: value,
      p_platform: platform,
      p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // Debug builds get sandbox APNs tokens; the server retries the other host if this guess is wrong.
      p_apns_env: platform === "ios" ? (process.env.NEXT_PUBLIC_APNS_ENV || "production") : null,
    });
  });
  await push.addListener("registrationError", (err) => console.warn("Push registration failed:", err));
  await push.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const url = (notification.data as { url?: string } | undefined)?.url;
    if (url && url.startsWith("/")) window.location.href = url;
  });
}

/** Ask for permission (shows the system prompt once) and register the device. */
export async function enablePush(): Promise<PushState> {
  if (!native()) return "unsupported";
  const push = await plugin();
  await listen();
  let { receive } = await push.checkPermissions();
  if (receive === "prompt" || receive === "prompt-with-rationale") receive = (await push.requestPermissions()).receive;
  if (receive !== "granted") return "denied";
  await push.register();
  return "granted";
}

/** On app start: if the player already allowed notifications, refresh the token silently. */
export async function resumePush(): Promise<void> {
  if ((await pushState()) === "granted") {
    await listen();
    await (await plugin()).register();
  }
}

export async function nudgeFriend(friendId: string): Promise<string> {
  const { data, error } = await getSupabase().functions.invoke("notify", { body: { action: "nudge", friend_id: friendId } });
  if (error) throw new Error(error.message);
  return (data as { result: string }).result;
}
