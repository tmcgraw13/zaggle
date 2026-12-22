"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { listFriendRequests, type FriendRequest } from "@/lib/social";

/** Fired after accepting/declining/sending so every badge refreshes. */
export const FRIENDS_CHANGED = "zaggle:friends-changed";

/** Pending friend requests for the signed-in player (refreshes on focus). */
export function useFriendRequests() {
  const { status } = useAuth();
  const [requests, setRequests] = useState<FriendRequest[]>([]);

  const refresh = useCallback(async () => {
    if (status !== "ready") return setRequests([]);
    try {
      setRequests(await listFriendRequests());
    } catch {
      /* offline or signed out: keep the last list */
    }
  }, [status]);

  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener(FRIENDS_CHANGED, onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(FRIENDS_CHANGED, onFocus);
    };
  }, [refresh]);

  const incoming = requests.filter((r) => r.direction === "incoming");
  return { requests, incoming, refresh };
}
