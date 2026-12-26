// Head-to-head records from live rooms. The database saves every round as it's
// played (public.duels); this only reads the caller's own stats.
import { getSupabase } from "./supabase";
import type { IconType } from "@/utils/randomIcon";

export type DuelResult = "win" | "loss" | "tie";

export interface DuelTotals {
  played: number;
  wins: number;
  losses: number;
  ties: number;
  avg_score: number;
  best_score: number;
  best_combo: number;
  best_word: string | null;
  best_word_points: number;
  win_streak: number;
  best_win_streak: number;
}

/** The caller's record against one player; wins and losses are the caller's. */
export interface Rival {
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
  badges?: string[];
  played: number;
  wins: number;
  losses: number;
  ties: number;
  my_avg: number;
  their_avg: number;
  my_best: number;
  their_best: number;
  last_at: string;
  /** Up to the last five results, oldest first. */
  form: DuelResult[];
}

export interface RecentDuel {
  id: string;
  started_at: string;
  score: number;
  result: DuelResult;
  place: number;
  players: number;
  /** Highest score first. Blocked and banned players are left out. */
  opponents: { user_id: string; display_name: string; icon: IconType; score: number }[];
}

export interface DuelStats {
  totals: DuelTotals;
  rivals: Rival[];
  recent: RecentDuel[];
}

export async function duelStats(): Promise<DuelStats> {
  const { data, error } = await getSupabase().rpc("duel_stats");
  if (error) throw new Error(error.message);
  return data as DuelStats;
}
