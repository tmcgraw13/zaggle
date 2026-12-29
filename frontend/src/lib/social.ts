// Friends, daily challenge runs and leaderboards (Supabase RPCs + the
// daily-play Edge Function). Phone numbers are only ever sent to
// friend_request_by_phone, which never sends anything back about them.
import { getSupabase } from "./supabase";
import type { IconType } from "@/utils/randomIcon";

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// ------------------------------------------------------------ friends
export interface Friend {
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
  today_score: number;
  played_today: boolean;
  week_score: number;
  streak: number;
  nudged_today: boolean;
  /** Finished days / weeks they beat all their own friends who played. */
  daily_wins: number;
  weekly_wins: number;
  best_streak: number;
  badges?: string[];
  /** Against everyone: 1 for winning a day; 5, 3 and 1 for the week's top three (public._diamonds). */
  diamonds?: number;
  /** Finished game room rounds, as counted on the duel stats page. */
  room_battles?: number;
}

export interface FriendRequest {
  id: string;
  direction: "incoming" | "outgoing";
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
  created_at: string;
}

export type RequestResult = "sent" | "accepted" | "already_friends" | "self" | "not_found";

export const REQUEST_RESULT_TEXT: Record<RequestResult, string> = {
  sent: "Request sent. They'll see it next time they open Zaggle.",
  accepted: "You're friends now!",
  already_friends: "You're already friends.",
  self: "That's you!",
  not_found: "No player with that username.",
};

/** A suggestion while adding a friend. */
export interface FoundPlayer {
  user_id: string;
  display_name: string;
  username: string;
  icon: IconType;
  relation: "none" | "friend" | "incoming" | "outgoing";
}

export const searchPlayers = (query: string) => rpc<FoundPlayer[]>("search_players", { p_query: query });
export const listFriends = () => rpc<Friend[]>("my_friends");
/** The signed-in player's own row, with the same stats as a friend's. */
export type MyStats = Omit<Friend, "nudged_today" | "badges">;
export const myStats = () => rpc<MyStats>("my_stats");

/** A place on the podium of a finished day or week. */
export interface Winner {
  place: 1 | 2 | 3;
  user_id: string;
  display_name: string;
  icon: IconType;
  score: number;
  is_me: boolean;
  /** What it paid. Only on results against everyone. */
  diamonds?: number;
}
export interface FriendResults {
  /** Last week's top three among you and your friends, best first. */
  week: Winner[];
}
/** Null while the weekly_medals flag is off. */
export const friendResults = () => rpc<FriendResults | null>("friend_results");

export const listFriendRequests = () => rpc<FriendRequest[]>("my_friend_requests");
export const requestByUsername = (username: string) =>
  rpc<RequestResult>("friend_request_by_username", { p_username: username });
export const requestByPhone = (phone: string) => rpc<RequestResult>("friend_request_by_phone", { p_phone: phone });
export const respondToRequest = (id: string, accept: boolean) =>
  rpc<string>("respond_friend_request", { p_id: id, p_accept: accept });
export const cancelRequest = (id: string) => rpc<void>("cancel_friend_request", { p_id: id });
export const removeFriend = (userId: string) => rpc<void>("remove_friend", { p_user: userId });

// ------------------------------------------------------------ report / block
export type ReportReason = "offensive_name" | "cheating" | "harassment" | "other";
export interface BlockedPlayer {
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
  created_at: string;
}
export const blockPlayer = (userId: string) => rpc<void>("block_player", { p_user: userId });
export const unblockPlayer = (userId: string) => rpc<void>("unblock_player", { p_user: userId });
export const listBlocks = () => rpc<BlockedPlayer[]>("my_blocks");
export const reportPlayer = (userId: string, reason: ReportReason, details: string, block: boolean) =>
  rpc<void>("report_player", { p_user: userId, p_reason: reason, p_details: details || null, p_block: block });

// ------------------------------------------------------------ leaderboards
export type LeaderboardScope = "today" | "week" | "friends" | "friends_today";

export interface LeaderRow {
  rank: number;
  user_id: string;
  display_name: string;
  username: string | null;
  icon: IconType;
  score: number;
  today_score: number;
  played_today: boolean;
  is_me: boolean;
  badges?: string[];
  /** On the boards that rank everyone. */
  diamonds?: number | null;
  /** On the friends lists. */
  weekly_wins?: number | null;
}

export const leaderboard = (scope: LeaderboardScope) => rpc<LeaderRow[]>("leaderboard", { p_scope: scope });

/** Results against everyone, best first. */
export interface LeaderboardWinners {
  /** Yesterday's winner, or nobody. */
  yesterday: Winner[];
  /** Last week's top three. */
  week: Winner[];
}
/** Null while the weekly_medals flag is off. */
export const leaderboardWinners = () => rpc<LeaderboardWinners | null>("leaderboard_winners");

// ------------------------------------------------------------ daily challenge
export interface DailyStatus {
  day: string;
  available: boolean;
  played: boolean;
  in_progress: boolean;
  score: number | null;
  words: { word: string; points: number }[];
  best_word: string | null;
  max_combo: number | null;
  rank: number | null;
  players: number;
  streak: number;
  best_streak: number;
}

export const dailyStatus = () => rpc<DailyStatus>("daily_status");

/** State of a run as returned by every daily-play action. */
export interface DailyRun {
  run_id: string;
  challenge_date: string;
  started_at: string;
  deadline: string;
  run_seconds: number;
  server_now: string;
  finished: boolean;
  hand: string[];
  /** The next few letters of the sequence, dealt as tiles are used. */
  next?: string[];
  score: number;
  combo: number;
  max_combo: number;
  words: { word: string; points: number }[];
  word_count: number;
  combo_window: number;
  // play / shuffle extras
  message?: string;
  valid?: boolean;
  swapped?: boolean;
  base_points?: number;
  combo_bonus?: number;
  difficulty_bonus?: number;
  points?: number;
  multiplier?: number;
  penalty_applied?: boolean;
  penalty_amount?: number;
  error?: string;
}

export async function dailyPlay(body: { action: "start" | "play" | "shuffle"; run_id?: string; word?: string }) {
  const { data, error } = await getSupabase().functions.invoke("daily-play", { body });
  if (error) {
    // Non-2xx responses still carry the run state (e.g. 409 "Time's up").
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const payload = (await ctx.json()) as DailyRun;
        if (payload.run_id || payload.error) return payload;
      } catch {
        /* fall through */
      }
    }
    throw new Error(error.message);
  }
  return data as DailyRun;
}

/** Next 4am drop in the challenge time zone, as a Date. */
export function nextDropAt(now = new Date()): Date {
  const tz = process.env.NEXT_PUBLIC_CHALLENGE_TZ || "America/New_York";
  const hour = Number(process.env.NEXT_PUBLIC_CHALLENGE_DROP_HOUR || 4);
  // Minutes since local midnight in the challenge zone.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const secsNow = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  let wait = hour * 3600 - secsNow;
  if (wait <= 0) wait += 86_400;
  return new Date(now.getTime() + wait * 1000);
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}

interface Opening {
  first: string[] | null;
  next: string[] | null;
}

export interface DailyRival {
  name: string;
  username: string | null;
  wins: number;
  losses: number;
  ties: number;
  streak: number;
  finished: boolean;
  split: (Opening & { score: number; words: (string | null)[] }) | null;
}

export interface DailyFriends extends Opening {
  day: string;
  code: string | null;
  invitation: { username: string; expired: boolean } | null;
  rivals: DailyRival[];
}

export const dailyFriends = (invite: string | null) =>
  rpc<DailyFriends | null>("daily_friends", { p_invite: invite });

export function inviteCode() {
  const code = new URLSearchParams(window.location.search).get("invite");
  return code && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(code) ? code : null;
}

export const allowedForDisplay = (word: string) => rpc<boolean>("name_allowed", { t: word });
