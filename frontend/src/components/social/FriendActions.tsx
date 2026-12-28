"use client";

import { useEffect, useRef, useState } from "react";
import { FiFlag, FiMoreHorizontal, FiUserMinus } from "react-icons/fi";
import { removeFriend, type Friend } from "@/lib/social";
import { useChallenge } from "./useChallenge";

const ITEM = "flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-bold disabled:opacity-60";

/** Challenge and "…" on a friend's row. Friends are rarely removed or reported, so those float in a menu. */
export default function FriendActions({ friend, disabled, onReport, onRemoved, onError }: {
  friend: Friend;
  disabled: boolean;
  onReport: () => void;
  onRemoved: () => void;
  /** Shown by the row, which has the space for it. */
  onError: (message: string | null) => void;
}) {
  const { available, busy: inviting, error, challenge } = useChallenge(friend.user_id);
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [removing, setRemoving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const locked = disabled || inviting || removing;

  useEffect(() => onError(error), [error, onError]);

  useEffect(() => {
    if (!open) return;
    setSure(false);
    // The last row's menu can start below the bottom of the screen.
    menu.current?.scrollIntoView({ block: "nearest" });
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const remove = async () => {
    // Only the second tap removes, so a stray one can't.
    if (!sure) return setSure(true);
    setRemoving(true);
    onError(null);
    try {
      await removeFriend(friend.user_id);
      onRemoved();
    } catch {
      onError("Couldn't remove this friend. Try again.");
      setRemoving(false);
      setOpen(false);
    }
  };

  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      <div ref={box} className="relative">
        <button
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${open ? "bg-white/10 text-white" : "text-white/70"}`}
          onClick={() => setOpen((shown) => !shown)}
          aria-expanded={open}
          aria-label={`More options for ${friend.display_name}`}
        >
          <FiMoreHorizontal size={20} />
        </button>
        {open && (
          <div
            ref={menu}
            className="absolute right-0 top-full z-20 mt-1 scroll-mb-3 rounded-2xl border border-white/15 bg-ink-600 p-1 shadow-2xl"
          >
            <button
              className={`${ITEM} ${sure ? "bg-rose-500 text-white" : "text-rose-300"}`}
              disabled={locked}
              onClick={remove}
              aria-label={sure ? `Confirm removing ${friend.display_name}` : `Remove ${friend.display_name} as a friend`}
            >
              <FiUserMinus size={16} /> {sure ? "Tap to confirm" : "Remove friend"}
            </button>
            <button
              className={`${ITEM} text-white/85`}
              onClick={() => { setOpen(false); onReport(); }}
              aria-label={`Report or block ${friend.display_name}`}
            >
              <FiFlag size={16} /> Report
            </button>
          </div>
        )}
      </div>
      {available && (
        <button
          className="h-9 rounded-xl bg-zap px-3 text-xs font-bold text-ink transition active:scale-95 disabled:opacity-60"
          disabled={locked}
          onClick={challenge}
          aria-label={`Challenge ${friend.display_name}`}
        >
          Challenge
        </button>
      )}
    </div>
  );
}
