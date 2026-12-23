"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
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

/** This player's requests, newest first. */
export function useAvatarRequests(): AvatarRequest[] {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [requests, setRequests] = useState<AvatarRequest[]>([]);
  useEffect(() => {
    if (!userId) return setRequests([]);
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
