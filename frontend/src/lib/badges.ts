import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase } from "./supabase";

export interface Badge {
  icon: string;
  name: string;
  how: string;
}

/** Badges the app knows how to draw. The database awards them (public.player_badges). */
export const BADGES: Record<string, Badge> = {
  game_room: { icon: "⚔️", name: "Room Rival", how: "Played in a live game room" },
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
