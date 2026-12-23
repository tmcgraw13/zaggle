import { Clipboard } from "@capacitor/clipboard";
import { isNativeApp } from "./platform";

/**
 * Text on the clipboard, or "" when there is none. Must be called from a tap.
 * In the app this goes through the native clipboard rather than the WebView's
 * own paste menu; iOS may ask the player to allow it, and throws if they don't.
 */
export async function readClipboardText(): Promise<string> {
  if (!isNativeApp()) return navigator.clipboard.readText();
  const { type, value } = await Clipboard.read();
  return type.startsWith("image/") ? "" : value;
}
