"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getSupabase, supabaseConfigured } from "./supabase";

/**
 * Feature flags players can see (live_games, daily_reminders, nudges, ...).
 * Admins flip them in the dashboard. Until they load, or if they can't be
 * loaded, every flag is off, so nothing flashes on and then off.
 */
const DEFAULTS: Record<string, boolean> = { live_games: false, daily_reminders: false, nudges: false, character_store: false, online_count: false, wins_and_streaks: false, streak_reminders: false, avatar_requests: false, friend_search: false, practice_round: false, badges: false, new_years_theme: false, new_years_ball: false, new_years_year: false, new_years_countdown: false, new_years_greeting: false, duel_stats: false };

/** Only signed-in players can read flags, so what was loaded belongs to one user (or to nobody). */
interface Loaded {
  user: string | null;
  flags: Record<string, boolean>;
}

let cache: Loaded | null = null;
let inflight: { user: string | null; promise: Promise<Loaded> } | null = null;

async function fetchFlags(user: string | null): Promise<Loaded> {
  const previous = cache?.user === user ? cache : { user, flags: DEFAULTS };
  if (!user || !supabaseConfigured()) return previous;
  const { data, error } = await getSupabase().from("feature_flags").select("key, enabled");
  if (error || !data) return previous;
  cache = { user, flags: { ...DEFAULTS, ...Object.fromEntries(data.map((f) => [f.key, f.enabled])) } };
  return cache;
}

export function useFlags(): Record<string, boolean> & { loaded: boolean } {
  const { status, session } = useAuth();
  const user = session?.user.id ?? null;
  const [state, setState] = useState<Loaded | null>(cache);
  useEffect(() => {
    if (status === "loading") return;
    let stale = false;
    // One fetch shared by every component; runs again when someone signs in.
    if (inflight?.user !== user) {
      const request = { user, promise: fetchFlags(user) };
      inflight = request;
      request.promise.finally(() => {
        if (inflight === request) inflight = null;
      });
    }
    inflight!.promise.then((next) => {
      if (!stale) setState(next);
    });
    return () => {
      stale = true;
    };
  }, [status, user]);
  const current = state?.user === user ? state : null;
  return { ...DEFAULTS, ...(current?.flags ?? {}), loaded: current !== null };
}
