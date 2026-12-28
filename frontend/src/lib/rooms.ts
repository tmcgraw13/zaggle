// Live rooms on Supabase. The lobby is SQL RPCs, tiles and scoring are the
// room-play Edge Function, and every change arrives as a Realtime "changed"
// message on the private channel "room:ABCD", after which the room is re-read.
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "./supabase";
import type { IconType } from "@/utils/randomIcon";

export interface RoomPlayer {
  user_id: string;
  display_name: string;
  icon: IconType;
  is_host: boolean;
  is_me: boolean;
  in_round: boolean;
  score: number;
  words: string[];
  badges?: string[];
  max_combo: number;
}

export interface RoomState {
  code: string;
  status: "lobby" | "playing" | "finished";
  round: number;
  host: string;
  started_at: string | null;
  deadline: string | null;
  server_now: string;
  players: RoomPlayer[];
  me: { in_round: boolean; hand: string[]; next?: string[]; combo: number };
}

export interface SeatResult {
  hand: string[];
  next?: string[];
  score: number;
  combo: number;
  max_combo: number;
  words: { word: string; points: number }[];
  word_count: number;
  combo_window: number;
  message?: string;
  valid?: boolean;
  swapped?: boolean;
  base_points?: number;
  points?: number;
  multiplier?: number;
  difficulty_bonus?: number;
  penalty_applied?: boolean;
  penalty_amount?: number;
  error?: string;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const createRoom = () => rpc<string>("create_room");
export const joinRoom = (code: string) => rpc<"ok" | "not_found">("join_room", { p_code: code });
export const leaveRoom = (code: string) => rpc<void>("leave_room", { p_code: code });
export const roomState = (code: string) => rpc<RoomState | null>("room_state", { p_code: code });
export const finishRoom = (code: string) => rpc<void>("finish_room", { p_code: code });
export const resetRoom = (code: string) => rpc<void>("reset_room", { p_code: code });

/** Calls room-play. Errors with a JSON body (time's up, not your turn…) come back as data. */
export async function roomPlay<T = SeatResult>(body: { action: "prepare" | "start" | "play" | "shuffle"; code: string; word?: string }): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke("room-play", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const parsed = ctx ? await ctx.json().catch(() => null) : null;
    if (parsed) return parsed as T;
    throw new Error(error.message);
  }
  return data as T;
}

/** A server time as a local timestamp, so every phone's clock agrees with the server. */
export function toLocalTime(serverTime: string, serverNow: string): string {
  return new Date(Date.parse(serverTime) + (Date.now() - Date.parse(serverNow))).toISOString();
}

export type JoinProblem = "not_found" | "off" | "error";

/**
 * Join the room, listen on its channel and keep `state` current.
 * Changes that arrive close together are re-read once, less often in big rooms.
 */
export function useRoom(code: string, enabled: boolean) {
  const [state, setState] = useState<RoomState | null>(null);
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerCount = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const s = await roomState(code);
      if (s) {
        playerCount.current = s.players.length;
        setState(s);
      } else setProblem("not_found"); // the room was closed, or we were removed
    } catch {
      /* keep the last state; the next change will retry */
    }
  }, [code]);

  const refreshSoon = useCallback(() => {
    // Don't restart a timer that's already running: in a busy room the next
    // change always comes before it ends, and the scores would never update.
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      refresh();
    }, Math.min(1000, Math.max(120, playerCount.current * 20)));
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !code) return;
    // An accepted invitation can go straight from one room to another.
    setState(null);
    setProblem(null);
    const supabase = getSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      try {
        const result = await joinRoom(code);
        if (cancelled) return;
        if (result !== "ok") return setProblem(result);
      } catch (e) {
        if (!cancelled) setProblem(e instanceof Error && e.message === "live_games_off" ? "off" : "error");
        return;
      }
      // The channel is private: Realtime checks we're in the room.
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (token) await supabase.realtime.setAuth(token);
      if (cancelled) return;
      channel = supabase
        .channel(`room:${code}`, { config: { private: true } })
        .on("broadcast", { event: "changed" }, refreshSoon)
        // Re-read after (re)connecting in case we missed something while offline.
        .subscribe((status) => status === "SUBSCRIBED" && refresh());
      refresh();
    })();

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (channel) supabase.removeChannel(channel);
    };
  }, [code, enabled, refresh, refreshSoon]);

  return { state, problem, refresh };
}
