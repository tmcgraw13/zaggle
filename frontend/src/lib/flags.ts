"use client";

import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase, supabaseConfigured } from "./supabase";

/**
 * Feature flags players can see (live_games, daily_reminders, nudges, ...).
 * Admins flip them in the dashboard. A single snapshot keeps the background,
 * menu and countdown in sync, even when a player changes accounts.
 */
const DEFAULTS: Record<string, boolean> = { live_games: false, daily_reminders: false, nudges: false, character_store: false, online_count: false, wins_and_streaks: false, streak_reminders: false, avatar_requests: false, avatar_pushes: false, notification_center: false, friend_search: false, practice_round: false, badges: false, new_years_theme: false, new_years_ball: false, new_years_year: false, new_years_countdown: false, new_years_greeting: false, duel_stats: false, daily_friends: false, room_invites: false, friend_request_push: false, weekly_medals: false, diamonds: false };

/** Never reuse signed-in switches for a visitor or another player. */
interface Loaded {
  user: string | null;
  flags: Record<string, boolean>;
}

type Flags = Record<string, boolean> & { loaded: boolean };
const FlagsContext = createContext<Flags>({ ...DEFAULTS, loaded: false });

export function useFlags(): Flags {
  return useContext(FlagsContext);
}

/** Is any kind of push notification switched on? */
export function sendsPushes(flags: Flags): boolean {
  return flags.daily_reminders || flags.streak_reminders || flags.nudges || flags.friend_request_push ||
    flags.avatar_pushes ||
    (flags.live_games && flags.room_invites);
}

export function FlagsProvider({ children }: { children: ReactNode }) {
  const { status, session } = useAuth();
  const user = session?.user.id ?? null;
  // As soon as a saved session is available, load flags alongside the profile.
  const waitingForSession = status === "loading" && !user;
  const path = usePathname();
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    if (waitingForSession || !supabaseConfigured()) return;
    let stale = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    // Recheck on navigation without hiding the current player's UI.
    async function refresh() {
      try {
        const query = user
          ? getSupabase().from("feature_flags").select("key, enabled")
          : getSupabase().rpc("title_screen_modes");
        const { data, error } = await query.abortSignal(controller.signal);
        if (error) throw error;
        const flags = Object.fromEntries((data ?? []).map((f: { key: string; enabled: boolean }) => [f.key, f.enabled]));
        if (!stale) setState({ user, flags });
      } catch {
        // A failed initial request must still let the player reach the menu.
        if (!stale) setState((prev) => prev?.user === user ? prev : { user, flags: DEFAULTS });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void refresh();
    return () => {
      stale = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [waitingForSession, user, path]);

  const current = !waitingForSession && state?.user === user ? state : null;
  const value = useMemo(() => ({
    ...DEFAULTS,
    ...current?.flags,
    loaded: current !== null || !supabaseConfigured(),
  }), [current]);
  return createElement(FlagsContext.Provider, { value }, children);
}
