import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "./supabase";

export interface Badge {
  icon: string;
  name: string;
  /** What its owner did: "Room Rival: Played in..." */
  how: string;
  /** How to earn it, for players who don't have it yet. */
  invite: string;
}

/** Badges the app knows how to draw. The database awards them (public.player_badges). */
export const BADGES: Record<string, Badge> = {
  challenger: {
    icon: "⚔️",
    name: "Challenger",
    how: "Challenged a friend to a word duel",
    invite: "Get this badge too by challenging a friend to a word duel. Create a room, send them the code, and it's yours once they play a word.",
  },
  game_room: {
    icon: "🛡️",
    name: "Room Rival",
    how: "Played in a live word duel",
    invite: "Get this badge too by playing in a word duel. Challenge a friend, or join a room with their code.",
  },
};

/** The signed-in player's badges, first earned first. */
export function useMyBadges(): string[] {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [badges, setBadges] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return setBadges([]);
    let stale = false;
    getSupabase()
      .from("player_badges")
      .select("badge")
      .order("earned_at")
      .then(({ data }) => {
        if (!stale && data) setBadges(data.map((b) => b.badge as string));
      });
    return () => {
      stale = true;
    };
  }, [userId]);
  return badges;
}
