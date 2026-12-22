import { Capacitor } from "@capacitor/core";

/** True inside the iOS/Android app, false in a regular browser. */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export const platform = (): "ios" | "android" | "web" =>
  Capacitor.getPlatform() as "ios" | "android" | "web";
