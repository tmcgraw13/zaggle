"use client";

// Inviting friends to a game room, through the notify Edge Function. They hear
// about it from a push notification and the bell (notifications.ts).
import { getSupabase } from "./supabase";

export type InviteResult =
  | "ok" | "already_invited" | "wait" | "already_in" | "not_friends" | "not_in_room" | "disabled";

// Who has a letter for the newest room, so the invite street also shows the
// ones sent by a Challenge button before the room was on screen.
let letters: { code: string; to: string[] } = { code: "", to: [] };

/** Friends already invited to this room from this device. */
export const lettersSent = (code: string): string[] => (letters.code === code ? letters.to : []);

/** Invite one friend, or all of them when `friendId` is left out. */
export async function inviteToRoom(code: string, friendId?: string) {
  const { data, error } = await getSupabase().functions.invoke("notify", {
    body: { action: "room_invite", code, friend_id: friendId },
  });
  if (error) {
    const status = (error as { context?: Response }).context?.status;
    throw new Error(status === 401 ? "signed_out" : error.message);
  }
  const { invites } = data as { invites: { user_id: string | null; result: InviteResult }[] };
  const delivered = invites.flatMap((i) => (i.user_id && (i.result === "ok" || i.result === "already_invited") ? [i.user_id] : []));
  letters = { code, to: Array.from(new Set(lettersSent(code).concat(delivered))) };
  return invites;
}
