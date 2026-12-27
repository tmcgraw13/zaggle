import { Share } from "@capacitor/share";
import { Clipboard } from "@capacitor/clipboard";
import { isNativeApp } from "./platform";

/** In an installed app, location.origin points back at the WebView. */
export function inviteUrl(path: string) {
  const origin = process.env.NEXT_PUBLIC_SHARE_ORIGIN || (isNativeApp() ? "https://zaggle.io" : window.location.origin);
  return new URL(path, origin);
}

export async function copyText(text: string) {
  if (isNativeApp()) await Clipboard.write({ string: text });
  else await navigator.clipboard.writeText(text);
}

/** Keep the link in the message so share targets don't drop the invitation. */
export async function shareInviteText(text: string) {
  try {
    if (isNativeApp()) await Share.share({ text });
    else if (navigator.share && window.isSecureContext) await navigator.share({ text });
    else {
      await copyText(text);
      return "copied";
    }
    return "shared";
  } catch (err) {
    if (err instanceof Error && (err.name === "AbortError" || /cancel/i.test(err.message))) return "cancelled";
    return "manual";
  }
}
