"use client";

// Push notifications in the iOS / Android app (Capacitor). The device token
// goes to Supabase (register_push_token); the notify Edge Function sends the
// daily reminder and friend nudges. Nothing happens on the web.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { getSupabase } from "./supabase";

export type PushState = "unsupported" | "prompt" | "granted" | "denied";

const native = () => Capacitor.isNativePlatform();

// Returns the module, never the plugin itself: anything an async function returns
// is checked for .then, which a Capacitor plugin takes for a native method, and
// the await never finishes.
const pushModule = () => import("@capacitor/push-notifications");

export async function pushState(): Promise<PushState> {
  if (!native()) return "unsupported";
  const { PushNotifications: push } = await pushModule();
  const { receive } = await push.checkPermissions();
  return receive === "granted" ? "granted" : receive === "denied" ? "denied" : "prompt";
}

const TOKEN_KEY = "zaggle:push-token";
// Set once the server has this device's token.
const SAVED_KEY = "zaggle:push-saved";
// Set when the player turns notifications off here. The system permission
// stays granted, so without it the next app start would register again.
const OFF_KEY = "zaggle:push-off";
// Set once the player has answered the automatic question. Android would let
// us ask a second time after a "no"; we don't.
const ASKED_KEY = "zaggle:push-asked";
const REGISTER_TIMEOUT_MS = 15_000;

// Opens a page of the app. PushPrompt sets it to the router's push: loading the
// URL instead would show the home page, which is what the app's built-in web
// server answers for every path without a file extension.
let openPage: (path: string) => void = () => {};

export function setPushNavigation(open: (path: string) => void) {
  openPage = open;
}

let listening: Promise<void> | null = null;
let waiting: { resolve: () => void; reject: (err: unknown) => void }[] = [];

/** Tell everyone waiting on register() how it went. */
function settle(err?: unknown) {
  const done = waiting;
  waiting = [];
  for (const w of done) if (err) w.reject(err); else w.resolve();
}

/** Can this device get notifications: allowed, not switched off here, and known to the server? */
export async function pushEnabled(): Promise<boolean> {
  return (
    (await pushState()) === "granted" &&
    localStorage.getItem(OFF_KEY) === null &&
    localStorage.getItem(SAVED_KEY) !== null
  );
}

/** Before signing out: stop this device getting the old account's notifications. */
export async function forgetThisDevice(): Promise<void> {
  const token = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
  if (!token) return;
  const { error } = await getSupabase().rpc("unregister_push_token", { p_token: token });
  if (error) throw error;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SAVED_KEY);
}

/** Fired when a push arrives or is tapped, so the bell reads its list again. */
export const NOTIFICATIONS_CHANGED = "zaggle:notifications-changed";
const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

// ios/App/App/AppIconPlugin.swift
const AppIcon = registerPlugin<{ setCount(options: { count: number }): Promise<void> }>("AppIcon");

/**
 * Show the bell's unread count on the app icon. The iPhone gets the number; Android counts the
 * notifications in its tray itself, so those stay until nothing is unread.
 */
export async function showCount(unread: number): Promise<void> {
  if (!native()) return;
  try {
    if (unread === 0 && document.visibilityState === "visible") {
      const { PushNotifications: push } = await pushModule();
      // Fails until this device has registered; that fires NOTIFICATIONS_CHANGED, which comes back here.
      await push.removeAllDeliveredNotifications().catch(() => {});
    }
    // After emptying the tray, which also sets the number to 0.
    if (Capacitor.isPluginAvailable("AppIcon")) await AppIcon.setCount({ count: unread });
  } catch (err) {
    console.warn("Showing the notification count failed:", err);
  }
}

/** Something was read here: correct the number on the player's iPhone too. An iPhone has already set its own. */
export function updateOtherPhones() {
  if (Capacitor.getPlatform() === "ios") return;
  getSupabase().functions.invoke("notify", { body: { action: "sync_count" } }).then(() => {}, () => {});
}

/** Listen for the token and for taps (opens the screen the notification points to). */
function listen(): Promise<void> {
  listening ??= addListeners().catch((err) => {
    listening = null;
    throw err;
  });
  return listening;
}

// Android shows a pop-up only for channels of high importance. AndroidManifest.xml
// makes this the channel for every push; until it exists, Android uses a quiet
// default one. Players can change it in the system settings, so a new importance
// here only reaches them under a new id (change both places).
const ANDROID_CHANNEL = {
  id: "alerts",
  name: "Reminders and friends",
  description: "Daily challenge reminders, nudges, friend requests and game invitations",
  importance: 4,
  vibration: true,
} as const;

async function addListeners() {
  const { PushNotifications: push } = await pushModule();
  if (Capacitor.getPlatform() === "android") {
    await push.createChannel(ANDROID_CHANNEL).catch((err) => console.warn("Creating the notification channel failed:", err));
  }
  await push.addListener("registration", async ({ value }) => {
    if (localStorage.getItem(OFF_KEY) !== null) return settle(new Error("Notifications were turned off"));
    localStorage.setItem(TOKEN_KEY, value);
    const platform = Capacitor.getPlatform() as "ios" | "android";
    const { error } = await getSupabase().rpc("register_push_token", {
      p_token: value,
      p_platform: platform,
      p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // Debug builds get sandbox APNs tokens; the server retries the other host if this guess is wrong.
      p_apns_env: platform === "ios" ? (process.env.NEXT_PUBLIC_APNS_ENV || "production") : null,
      p_shows_count: Capacitor.isPluginAvailable("AppIcon"),
    });
    if (error) console.warn("Saving the push token failed:", error);
    else {
      localStorage.setItem(SAVED_KEY, "1");
      changed();
    }
    settle(error ?? undefined);
  });
  await push.addListener("registrationError", (err) => {
    console.warn("Push registration failed:", err);
    settle(err);
  });
  await push.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const { url, kind } = (notification.data ?? {}) as { url?: string; kind?: string };
    if (url?.startsWith("/")) openPage(url);
    // Seen by tapping it, so the bell needn't count it. Kinds it doesn't list change nothing.
    if (kind) getSupabase().rpc("read_notifications", { p_kind: kind }).then(changed, () => {});
  });
  await push.addListener("pushNotificationReceived", changed);
}

/** Get a device token and save it. Rejects if either step fails or takes too long. */
async function register(): Promise<void> {
  await listen();
  const { PushNotifications: push } = await pushModule();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saved = new Promise<void>((resolve, reject) => {
    waiting.push({ resolve, reject });
    timer = setTimeout(() => reject(new Error("Push registration timed out")), REGISTER_TIMEOUT_MS);
  });
  try {
    await Promise.all([push.register(), saved]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask for permission (shows the system prompt once) and register the device.
 * Rejects if permission was given but the device couldn't be registered.
 */
export async function enablePush(): Promise<PushState> {
  if (!native()) return "unsupported";
  const { PushNotifications: push } = await pushModule();
  let { receive } = await push.checkPermissions();
  if (receive === "prompt" || receive === "prompt-with-rationale") receive = (await push.requestPermissions()).receive;
  if (receive !== "granted") return "denied";
  const wasOff = localStorage.getItem(OFF_KEY);
  localStorage.removeItem(OFF_KEY);
  try {
    await register();
  } catch (err) {
    if (wasOff !== null) localStorage.setItem(OFF_KEY, wasOff);
    throw err;
  }
  return "granted";
}

let asking = false;

/** The automatic question after signing in. Does nothing if this device has already answered it. */
export async function askForPushOnce(): Promise<void> {
  if (asking || !native() || localStorage.getItem(ASKED_KEY) !== null || localStorage.getItem(OFF_KEY) !== null) return;
  asking = true;
  try {
    if ((await pushState()) !== "prompt") return;
    try {
      await enablePush();
    } finally {
      // Not if the app was closed with the question still open: then it's asked again.
      if ((await pushState()) !== "prompt" || Capacitor.getPlatform() === "android") localStorage.setItem(ASKED_KEY, "1");
    }
  } finally {
    asking = false;
  }
}

/** Stop notifications on this device until the player turns them back on. */
export async function disablePush(): Promise<void> {
  localStorage.setItem(OFF_KEY, "1");
  try {
    await forgetThisDevice();
  } catch (err) {
    localStorage.removeItem(OFF_KEY);
    throw err;
  }
}

/** On app start: if the player already allowed notifications, refresh the token silently. */
export async function resumePush(): Promise<void> {
  if ((await pushState()) === "granted" && localStorage.getItem(OFF_KEY) === null) await register();
}

export async function nudgeFriend(friendId: string): Promise<string> {
  const { data, error } = await getSupabase().functions.invoke("notify", { body: { action: "nudge", friend_id: friendId } });
  if (error) throw new Error(error.message);
  return (data as { result: string }).result;
}
