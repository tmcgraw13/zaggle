import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { isNativeApp } from "./platform";

/** Light tap for a letter or a normal word; celebratory buzz for big moments. */
export function buzz(kind: "key" | "tap" | "big" | "error") {
  if (isNativeApp()) {
    const p =
      kind === "big"
        ? Haptics.notification({ type: NotificationType.Success })
        : kind === "error"
        ? Haptics.notification({ type: NotificationType.Error })
        : Haptics.impact({ style: ImpactStyle.Light });
    p.catch(() => {});
    return;
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(kind === "big" ? [30, 40, 60] : kind === "error" ? [60] : kind === "key" ? 8 : 20);
  }
}
