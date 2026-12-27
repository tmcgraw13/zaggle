// Start with CAT available, then deal a wildcard in the first refill.
export const PRACTICE_HAND = "CATSERN".split("");
export const PRACTICE_LETTERS = "_LODIPEHMAGSTUR_BEANDLIKOTEWISRAFNE_COTYDALEMPURISH".split("");

/** Whether this device has been through (or skipped) the practice round. */
const KEY = "zaggle:practiced";

export function hasPracticed(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true; // storage is off: don't ask every time
  }
}

export function markPracticed(): void {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* fine, they'll be offered it again */
  }
}
