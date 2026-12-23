"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "@/lib/flags";
import { getSupabase } from "@/lib/supabase";

const OnlineContext = createContext<number | null>(null);

/** How many players are online, including you. Null until known. */
export const useOnlineCount = () => useContext(OnlineContext);

const ID_KEY = "zaggle:online-id";

/**
 * A random ID for this device, so several tabs count once. Deliberately not
 * the player's ID: everyone on the channel can see it.
 */
function onlineId(): string {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const saved = localStorage.getItem(ID_KEY);
    if (saved) return saved;
    const id = fresh();
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return fresh(); // storage blocked
  }
}

/**
 * Counts this player as online wherever they are in the app, through Supabase
 * Presence on the private "online" channel. Wraps the whole app so people in
 * a game count too, not just those looking at the Friends page.
 */
export function OnlineProvider({ children }: { children: React.ReactNode }) {
  const { status, session } = useAuth();
  const flags = useFlags();
  const [count, setCount] = useState<number | null>(null);
  const user = session?.user.id;
  const enabled = status === "ready" && flags.online_count;

  useEffect(() => {
    if (!enabled || !user) return;
    const supabase = getSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      // The channel is private, so Realtime needs the session's token first.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const joined = supabase.channel("online", { config: { private: true, presence: { key: onlineId() } } });
      channel = joined;
      joined
        .on("presence", { event: "sync" }, () => {
          if (!cancelled) setCount(Object.keys(joined.presenceState()).length);
        })
        .subscribe((s) => {
          if (cancelled) return;
          if (s === "SUBSCRIBED") joined.track({});
          else setCount(null); // disconnected: hide the count rather than show an old one
        });
    })().catch(() => {});

    return () => {
      cancelled = true;
      setCount(null);
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, user]);

  return <OnlineContext.Provider value={count}>{children}</OnlineContext.Provider>;
}
