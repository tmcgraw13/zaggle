"use client";

import { useEffect, useState } from "react";
import { getSupabase, supabaseConfigured } from "./supabase";

/**
 * Feature flags players can see (live_games, daily_reminders, nudges, ...).
 * Admins flip them in the dashboard. Until they load, every flag reads as
 * its default here, so nothing flashes on and then off.
 */
const DEFAULTS: Record<string, boolean> = { live_games: true, daily_reminders: false, nudges: false, character_store: false };

let cache: Record<string, boolean> | null = null;
let inflight: Promise<Record<string, boolean>> | null = null;

async function fetchFlags(): Promise<Record<string, boolean>> {
  if (!supabaseConfigured()) return DEFAULTS;
  const { data, error } = await getSupabase().from("feature_flags").select("key, enabled");
  if (error || !data) return cache ?? DEFAULTS;
  cache = { ...DEFAULTS, ...Object.fromEntries(data.map((f) => [f.key, f.enabled])) };
  return cache as Record<string, boolean>;
}

export function useFlags(): Record<string, boolean> & { loaded: boolean } {
  const [flags, setFlags] = useState<Record<string, boolean> | null>(cache);
  useEffect(() => {
    // One fetch per page load shared by every component; refresh in the background.
    inflight ??= fetchFlags().finally(() => (inflight = null));
    inflight.then(setFlags);
  }, []);
  return { ...DEFAULTS, ...(flags ?? {}), loaded: flags !== null };
}
