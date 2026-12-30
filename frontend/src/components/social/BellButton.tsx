"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { FiBell, FiChevronRight } from "react-icons/fi";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { useNotifications, type AppNotification } from "@/lib/notifications";
import { isNativeApp, storeForThisDevice } from "@/lib/platform";
import { leaveRoom } from "@/lib/rooms";
import { respondToRequest } from "@/lib/social";
import { FRIENDS_CHANGED } from "./useFriendRequests";

/** The bell, with the number of notifications that haven't been seen. Opens a small tray under it. */
export default function BellButton() {
  const { available, items, unread, refresh, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  // Opening the tray reads everything; these keep their dot until it's closed.
  const [fresh, setFresh] = useState<string[]>([]);
  const bell = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || unread === 0) return;
    setFresh((ids) => ids.concat(items.filter((n) => !n.read).map((n) => n.id)));
    markRead();
  }, [open, unread, items, markRead]);

  if (!available) return null;
  const close = () => { setOpen(false); setFresh([]); };

  return (
    <>
      <button
        ref={bell}
        type="button"
        onClick={() => {
          if (open) return close();
          setOpen(true);
          refresh(); // a room may have closed since
        }}
        className="icon-btn relative"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Notifications"
      >
        <FiBell size={18} />
        {unread > 0 && (
          <span aria-hidden className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums">
            {unread}
          </span>
        )}
      </button>
      {open && <Tray bell={bell} items={items} fresh={fresh} onClose={close} />}
    </>
  );
}

/** Floats over the page, just below the bell. A tap outside or Escape closes it. */
function Tray({ bell, items, fresh, onClose }: {
  bell: React.RefObject<HTMLButtonElement>;
  items: AppNotification[];
  fresh: string[];
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    const follow = () => {
      const b = bell.current?.getBoundingClientRect();
      if (!b) return;
      const width = Math.min(window.innerWidth - 24, 380);
      const left = Math.min(Math.max(12, b.right - width), window.innerWidth - width - 12);
      const top = b.bottom + 10;
      setPlace({
        top, left, width,
        maxHeight: Math.min(460, window.innerHeight - top - 24),
        transformOrigin: `${b.left + b.width / 2 - left}px 0`, // grows out of the bell
      });
    };
    follow();
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, [bell]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      bell.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // Only when it opens: taking the focus again would interrupt whoever is using it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[60]" onClick={onClose} aria-hidden />
      <div ref={panel} role="dialog" aria-label="Notifications" tabIndex={-1} style={place} className="bell-tray">
        <p className="px-4 pt-3.5 pb-2 text-[15px] font-bold">Notifications</p>
        <div className="min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-2 pb-2">
          {items.length === 0 ? (
            <div className="px-6 pt-4 pb-8 text-center">
              <FiBell size={22} aria-hidden className="mx-auto text-white/40" />
              <p className="mt-3 font-semibold">You&apos;re all caught up</p>
              <p className="mt-1 text-sm text-white/60">Reminders, nudges, friend requests and game invitations show up here.</p>
            </div>
          ) : (
            <ul>{items.map((n) => <Row key={n.id} item={n} isNew={fresh.includes(n.id) || !n.read} onLeave={onClose} />)}</ul>
          )}
        </div>
      </div>
    </>,
    document.body
  );
}

const PAGES: Partial<Record<AppNotification["kind"], string>> = {
  daily: "/daily", streak: "/daily", nudge: "/daily",
  friend_request: "/friends", friend_accepted: "/friends",
  avatar_ready: "/?profile=avatar", avatar_offer: "/?profile=avatar",
};

const GET_APP = "/get-app";

/** What it says, in the push's words, and where a tap goes. */
function describe(n: AppNotification): { title: string; text: string; page: string | null } {
  const who = n.display_name ?? "A player";
  if (n.kind === "room_invite" && !n.room_code) return { title: who, text: "invited you to a game that has ended", page: null };
  if (n.kind === "friend_accepted") return { title: who, text: "accepted your friend request", page: "/friends" };
  if (n.kind === "announcement") {
    // The app has no use for a link to itself.
    const page = n.page === GET_APP && isNativeApp() ? null : n.page;
    return { title: n.title ?? "Zaggle", text: n.body ?? "", page: page || null };
  }
  const page = n.room_code ? `/room?code=${n.room_code}` : n.request_id ? null : PAGES[n.kind] ?? null;
  return { title: n.title ?? "Zaggle", text: n.body ?? "", page };
}

function shortAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

function Row({ item, isNew, onLeave }: { item: AppNotification; isNew: boolean; onLeave: () => void }) {
  const router = useRouter();
  const { refresh } = useNotifications();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { title, text, page } = describe(item);
  const open = () => {
    onLeave();
    const store = page === GET_APP && storeForThisDevice();
    if (store) return window.location.assign(store);
    // Joining another room means leaving this one.
    const here = window.location.pathname.startsWith("/room") && new URLSearchParams(window.location.search).get("code");
    if (item.room_code && here) leaveRoom(here.toUpperCase()).catch(() => {});
    if (page) router.push(page);
  };

  const answer = async (accept: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      await respondToRequest(item.request_id!, accept);
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
      await refresh();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  const content = (
    <>
      <span aria-hidden className="relative w-10 h-10 flex-shrink-0 rounded-full bg-white/[0.07] p-1.5 flex items-center justify-center text-lg">
        {item.icon ? <PlayerIcon icon={item.icon} /> : item.kind === "daily" ? "⚡" : item.kind === "streak" ? "🔥" : item.kind === "announcement" ? "📣" : "🎨"}
      </span>
      <span className="flex-1 min-w-0 text-sm leading-snug break-words text-white/70">
        <b className="font-bold text-white">{title}</b> {text}
      </span>
      <span className="flex-shrink-0 flex items-center gap-1.5 text-xs text-white/55 tabular-nums">
        {shortAgo(item.created_at)}
        {isNew && <span className="w-2 h-2 rounded-full bg-red-500"><span className="sr-only">New</span></span>}
      </span>
    </>
  );
  // Its own button, so it's clear what a tap does.
  const action = item.room_code ? `Join room ${item.room_code}` : item.kind === "avatar_offer" ? "Request my avatar" : page === GET_APP ? "Get the app" : null;
  const row = "w-full flex items-center gap-3 p-2 rounded-2xl text-left";

  return (
    <li>
      {page && !action ? (
        <button type="button" className={`${row} transition-colors hover:bg-white/[0.06] active:bg-white/10`} onClick={open}>{content}</button>
      ) : (
        <div className={row}>{content}</div>
      )}
      {(item.request_id || action) && (
        <div className="pl-[3.75rem] pb-2 flex gap-2">
          {action ? (
            <button type="button" className="tray-action bg-zap text-ink" onClick={open}>{action}<FiChevronRight aria-hidden /></button>
          ) : (
            <>
              <button type="button" className="tray-action bg-zap text-ink" disabled={busy} onClick={() => answer(true)}>Accept</button>
              <button type="button" className="tray-action bg-white/10" disabled={busy} onClick={() => answer(false)}>Decline</button>
            </>
          )}
        </div>
      )}
      {failed && <p role="alert" className="pl-[3.75rem] pb-2 text-sm text-rose-400">That didn&apos;t work. Try again.</p>}
    </li>
  );
}
