"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "./flags";
import { getSupabase } from "./supabase";

/** A custom avatar a player asked for. Once `ready`, it's theirs to wear. */
export interface AvatarRequest {
  id: string;
  description: string;
  status: "open" | "ready" | "declined";
  avatar_name: string | null;
  file: string | null;
  note: string | null;
  created_at: string;
}

const CHANGED = "zaggle:avatar-requests-changed";

const PROBLEMS: Record<string, string> = {
  requests_closed: "Custom avatar requests have closed.",
  already_requested: "You've already asked for an avatar.",
  too_many_requests: "That's enough requests for today. Try again tomorrow.",
};

export async function requestAvatar(description: string): Promise<void> {
  const { error } = await getSupabase().rpc("request_avatar", { p_description: description });
  if (error) throw new Error(PROBLEMS[error.message] ?? "Couldn't send your request. Try again.");
  window.dispatchEvent(new Event(CHANGED));
}

/** This player's requests, newest first; null until they've loaded. */
export function useAvatarRequests(): AvatarRequest[] | null {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [requests, setRequests] = useState<AvatarRequest[] | null>(null);
  useEffect(() => {
    setRequests(null);
    if (!userId) return;
    const load = async () => {
      const { data } = await getSupabase()
        .from("avatar_requests")
        .select("id, description, status, avatar_name, file, note, created_at")
        .order("created_at", { ascending: false });
      if (data) setRequests(data as AvatarRequest[]);
    };
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [userId]);
  return requests;
}

/** What this player last saw in the custom avatar section, on this device. */
const seenKey = (userId: string) => `zaggle:avatar-seen:${userId}`;

/**
 * Whether to point the player at the custom avatar section: once for the free
 * offer, and again when their avatar is ready. Opening the section clears it.
 */
export function useAvatarNews(requests: AvatarRequest[] | null): { news: boolean; markSeen: () => void } {
  const { session, profile } = useAuth();
  const flags = useFlags();
  const userId = session?.user.id;
  const [seen, setSeen] = useState<{ user: string; value: string | null } | null>(null);

  useEffect(() => {
    if (!userId) return setSeen(null);
    try {
      setSeen({ user: userId, value: localStorage.getItem(seenKey(userId)) });
    } catch {
      setSeen(null); // storage is off: no badge, rather than one that keeps coming back
    }
  }, [userId]);

  const latest = requests?.[0];
  let current: string | null = null;
  if (latest?.status === "ready" && profile?.icon !== `custom/${latest.file}`) current = latest.file;
  else if (requests?.length === 0 && flags.avatar_requests) current = "offer";

  const markSeen = useCallback(() => {
    if (!userId || !current) return;
    setSeen({ user: userId, value: current });
    try {
      localStorage.setItem(seenKey(userId), current);
    } catch {
      /* fine, they'll see the badge again */
    }
  }, [userId, current]);

  return { news: current !== null && seen !== null && seen.user === userId && seen.value !== current, markSeen };
}
