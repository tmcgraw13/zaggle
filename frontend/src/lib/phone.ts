/** Phone helpers. Numbers without a leading + are treated as US (+1). */

export function digitsOnly(input: string): string {
  return input.replace(/\D/g, "");
}

/** Convert what the player typed into E.164 (+15555550100), or null if it can't be. */
export function toE164(input: string): string | null {
  const trimmed = input.trim();
  const digits = digitsOnly(trimmed);
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** Format as the player types: (555) 555-0100. International numbers are left alone. */
export function formatAsTyped(input: string): string {
  if (input.trim().startsWith("+")) return input;
  let d = digitsOnly(input);
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  d = d.slice(0, 10);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Friendly display of an E.164 number. */
export function prettyPhone(e164: string): string {
  if (e164.startsWith("+1") && e164.length === 12) return formatAsTyped(e164.slice(2));
  return e164;
}
