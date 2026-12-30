"use client";

// The bell: what happened to the player in the last two weeks, on the web and
// in the apps. The database writes the list (see _notify_in_app) and says
// "changed" on the private channel "notifications:<my id>". The number on the
// app icon is this list's unread count.
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import type { IconType } from "@/utils/randomIcon";
import { useFlags } from "./flags";
import { NOTIFICATIONS_CHANGED, showCount, updateOtherPhones } from "./push";
import { getSupabase } from "./supabase";

export interface AppNotification {
  id: string;
  kind: "daily" | "streak" | "nudge" | "friend_request" | "friend_accepted" | "room_invite" | "avatar_ready" | "avatar_offer" | "announcement";
  display_name: string | null;
  icon: IconType | null;
  detail: string | null;
  created_at: string;
  read: boolean;
  /** A friend request that can still be answered. */
  request_id: string | null;
  /** An invitation whose room is still open. */
  room_code: string | null;
  /** The push's wording (public.push_messages) with its {words} filled in; null if this isn't pushed. */
  title: string | null;
  body: string | null;
  /** Where an announcement goes; empty if nowhere. */
  page: string | null;
}

type Row = AppNotification & { values: Record<string, string | number | null> };

/** Same as in the notify function. One pass, so a player's name can't fill in anything else. */
function fillIn({ values, ...n }: Row): AppNotification {
  const fill = (text: string | null) => text && text.replace(/\{(\w+)\}/g, (all, key) => String(values?.[key] ?? all));
  return { ...n, title: fill(n.title), body: fill(n.body) };
}

interface Bell {
  /** Is the bell part of the game at the moment (notification_center)? */
  available: boolean;
  /** Phones that get this player's push notifications; null until known. */
  phones: number | null;
  items: AppNotification[];
  unread: number;
  refresh: () => Promise<void>;
  markRead: () => Promise<void>;
}

const BellContext = createContext<Bell>({ available: false, phones: null, items: [], unread: 0, refresh: async () => {}, markRead: async () => {} });
export const useNotifications = () => useContext(BellContext);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { status, session } = useAuth();
  const flags = useFlags();
  const path = usePathname();
  const user = session?.user.id;
  const signedIn = status === "ready" && !!user;
  const enabled = signedIn && flags.notification_center;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [phones, setPhones] = useState<number | null>(null);
  const latest = useRef(0);
  const lastUnread = useRef(0);

  const refresh = useCallback(async () => {
    const read = ++latest.current;
    if (!enabled) {
      setItems([]);
      setPhones(null);
      lastUnread.current = 0;
      // Not while the page is still finding out who is signed in.
      if (status !== "loading" && (!signedIn || flags.loaded)) showCount(0);
      return;
    }
    const [{ data, error }, mine] = await Promise.all([
      getSupabase().rpc("my_notifications", { p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "" }), // for reminders due by now
      getSupabase().rpc("my_push_phones"),
    ]);
    if (error || mine.error || read !== latest.current) return; // offline, or a newer answer is coming
    const next = ((data ?? []) as Row[]).map(fillIn);
    const unread = next.filter((n) => !n.read).length;
    setItems(next);
    setPhones(mine.data as number);
    showCount(unread);
    if (unread < lastUnread.current) updateOtherPhones();
    lastUnread.current = unread;
  }, [enabled, signedIn, status, flags.loaded]);

  useEffect(() => {
    refresh();
    const onChange = () => { refresh(); };
    // The phone apps don't always get "focus" when they're opened again.
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", onChange);
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onChange);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, path]);

  useEffect(() => {
    if (!enabled) return;
    const supabase = getSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      await supabase.realtime.setAuth(); // the channel is private
      if (cancelled) return;
      channel = supabase
        .channel(`notifications:${user}`, { config: { private: true } })
        .on("broadcast", { event: "changed" }, () => { refresh(); })
        // Re-read after reconnecting in case one arrived while offline.
        .subscribe((s) => { if (s === "SUBSCRIBED") refresh(); });
    })().catch(() => {});
    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled, user, refresh]);

  const markRead = useCallback(async () => {
    const { error } = await getSupabase().rpc("read_notifications");
    if (!error) await refresh();
  }, [refresh]);

  const unread = items.filter((n) => !n.read).length;
  const value = useMemo(
    () => ({ available: enabled, phones, items, unread, refresh, markRead }),
    [enabled, phones, items, unread, refresh, markRead]
  );
  return createElement(BellContext.Provider, { value }, children);
}
