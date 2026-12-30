import { Capacitor } from "@capacitor/core";

/** True inside the iOS/Android app, false in a regular browser. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export const APP_STORE = "https://apps.apple.com/us/app/zaggle-daily-word-battle/id6850956039";
export const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.tek19.zaggle";

/** The store for the phone or tablet this browser is on; null on a computer. */
export function storeForThisDevice(): string | null {
  if (/android/i.test(navigator.userAgent)) return PLAY_STORE;
  // An iPad says it's a Mac, but Macs don't have touch screens.
  if (/iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return APP_STORE;
  return null;
}

/**
 * Does Safari show its own "get the app" bar here (the itunes tag in app/layout.tsx)? Only Safari itself:
 * other iPhone browsers, pages opened inside apps and the site on the Home Screen don't name a "Version/".
 */
export function safariOffersApp(): boolean {
  return storeForThisDevice() === APP_STORE && /Version\/.*Safari\//.test(navigator.userAgent);
}

export const platform = (): "ios" | "android" | "web" =>
  Capacitor.getPlatform() as "ios" | "android" | "web";
