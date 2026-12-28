"use client";

// Invitations to a game room between friends. Sending goes through the notify
// Edge Function; an open app hears about new ones, and ones whose room has
// closed, on the private Realtime channel "invites:<my id>" and then re-reads
// my_room_invites().
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import type { IconType } from "@/utils/randomIcon";
import { useFlags } from "./flags";
import { getSupabase } from "./supabase";

export interface RoomInvite {
  user_id: string;
  display_name: string;
  icon: IconType;
  room_code: string;
  created_at: string;
}

export type InviteResult =
  | "ok" | "already_invited" | "wait" | "already_in" | "not_friends" | "not_in_room" | "full" | "disabled";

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

/** Invitations waiting for this player, newest first. */
export function useRoomInvites() {
  const { status, session } = useAuth();
  const flags = useFlags();
  const path = usePathname();
  const user = session?.user.id;
  const enabled = status === "ready" && !!user && flags.room_invites && flags.live_games;
  const [invites, setInvites] = useState<RoomInvite[]>([]);

  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const read = ++latest.current;
    if (!enabled) return setInvites([]);
    const { data, error } = await getSupabase().rpc("my_room_invites");
    // A slow older answer mustn't bring back a letter whose room has closed.
    if (!error && read === latest.current) setInvites((data ?? []) as RoomInvite[]);
  }, [enabled]);

  // Also covers invitations that ran out, or whose sender has left the room.
  useEffect(() => {
    refresh();
    // The phone apps don't always get "focus" when they're opened again.
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, path]);

  useEffect(() => {
    if (!enabled) return;
    const supabase = getSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      await supabase.realtime.setAuth(); // the channel is private
      if (cancelled) return;
      channel = supabase
        .channel(`invites:${user}`, { config: { private: true } })
        .on("broadcast", { event: "changed" }, refresh)
        // Re-read after reconnecting in case one arrived while offline.
        .subscribe((s) => s === "SUBSCRIBED" && refresh());
    })().catch(() => {});
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, user, refresh]);

  /** Take one off the screen; `decline` also tells the server not to show it again. */
  const close = useCallback((invite: RoomInvite, decline: boolean) => {
    setInvites((all) => all.filter((i) => i.user_id !== invite.user_id));
    if (decline) getSupabase().rpc("dismiss_room_invite", { p_from: invite.user_id }).then(() => {}, () => {});
  }, []);

  return { invites, close };
}
