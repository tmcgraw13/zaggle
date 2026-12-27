/** The custom avatar this device has seen its player wear. Kept by file, so a redrawn one counts as new. */
const KEY = "zaggle:worn-avatar";

export function hasWornAvatar(icon: string): boolean {
  try {
    return localStorage.getItem(KEY) === icon;
  } catch {
    return false;
  }
}

export function noteWornAvatar(icon: string | undefined): void {
  if (!icon?.startsWith("custom/")) return;
  try {
    localStorage.setItem(KEY, icon);
  } catch {
    /* fine, the profile offers it again when they switch away */
  }
}
