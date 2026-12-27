/** Name rules, mirroring the check constraints on public.profiles, and messages for when they're broken. */
export const NAME_MAX = 12;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 15;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, "").toLowerCase();
}

/** What's wrong with a name as typed, or null. An empty name isn't reported; forms just keep Save off. */
export function nameProblem(name: string): string | null {
  // Count characters the way Postgres does, so an emoji is one.
  return Array.from(name.trim()).length > NAME_MAX ? `Names can be up to ${NAME_MAX} characters.` : null;
}

/** What's wrong with a username, already normalized, or null. */
export function usernameProblem(handle: string): string | null {
  if (/[^a-z0-9_]/.test(handle)) return "Usernames can only use letters, numbers and _.";
  if (handle.length > USERNAME_MAX) return `Usernames can be up to ${USERNAME_MAX} characters.`;
  if (handle.length < USERNAME_MIN) return `Usernames need at least ${USERNAME_MIN} characters.`;
  return null;
}

/** A failed profile save whose message is written for the player. */
export class ProfileError extends Error {}

/** Turns a failed write to `profiles` into something the player can act on. */
export function toProfileError(
  error: { code?: string; message: string; details?: string | null },
  status: number
): ProfileError {
  const text = `${error.message} ${error.details ?? ""}`;
  if (error.code === "23505") return new ProfileError("That username is taken.");
  if (error.message === "name_not_allowed") {
    const what = error.details === "username" ? "username" : "name";
    return new ProfileError(`That ${what} isn't allowed. Please pick another.`);
  }
  if (text.includes("profiles_display_name_check")) {
    return new ProfileError(`Names need to be 1 to ${NAME_MAX} characters.`);
  }
  if (text.includes("profiles_username_format")) {
    return new ProfileError(`Usernames need to be ${USERNAME_MIN} to ${USERNAME_MAX} letters, numbers or _.`);
  }
  // supabase-js reports a request that never got an answer as status 0.
  if (status === 0) return new ProfileError("Couldn't connect. Check your internet and try again.");
  return new ProfileError("Couldn't save that. Try again.");
}

export function profileErrorMessage(err: unknown): string {
  return err instanceof ProfileError ? err.message : "Something went wrong. Try again.";
}
