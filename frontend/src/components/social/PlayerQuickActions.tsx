"use client";

import { useEffect, useState } from "react";
import { FiCheck, FiFlag, FiUserMinus, FiUserPlus } from "react-icons/fi";
import { listFriendRequests, listFriends, requestByUsername, type FoundPlayer } from "@/lib/social";
import type { PlayerRef } from "./PlayerActions";
import { FRIENDS_CHANGED } from "./useFriendRequests";

type Relation = FoundPlayer["relation"];

const LABEL: Record<Relation, string> = { none: "Add", incoming: "Accept", outgoing: "Sent", friend: "Friends" };
const SPOKEN: Record<Relation, (name: string) => string> = {
  none: (name) => `Add ${name} as a friend`,
  incoming: (name) => `Accept ${name}'s friend request`,
  outgoing: (name) => `Friend request sent to ${name}`,
  friend: (name) => `You and ${name} are friends`,
};

const BUTTON = "flex w-14 flex-shrink-0 flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold";

/** Space beside a player's name that grows to fit one of these buttons when they're tapped. */
export function SideSlot({ open, side, children }: { open: boolean; side: "left" | "right"; children: React.ReactNode }) {
  return (
    <div
      className={`flex flex-shrink-0 overflow-hidden transition-[width] duration-200 motion-reduce:transition-none ${
        side === "right" ? "justify-end" : ""
      } ${open ? "w-[3.875rem]" : "w-0"}`}
    >
      {open && children}
    </div>
  );
}

/** Flag button; the caller opens the report / block sheet. */
export function ReportButton({ player, onClick }: { player: PlayerRef; onClick: () => void }) {
  return (
    <button
      className={`${BUTTON} bg-white/10 text-white/70`}
      onClick={onClick}
      aria-label={`Report or block ${player.display_name}`}
    >
      <FiFlag size={16} />
      Report
    </button>
  );
}

/** Sends (or accepts) a friend request. Shows nothing for players without a username. */
export function AddFriendButton({
  player,
  onError,
}: {
  player: PlayerRef;
  /** Called with a message when adding fails, and with null when it's retried. */
  onError: (message: string | null) => void;
}) {
  const [relation, setRelation] = useState<Relation | null>(null); // null until known
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    Promise.all([listFriends(), listFriendRequests()])
      .then(([friends, requests]) => {
        if (stale) return;
        if (friends.some((f) => f.user_id === player.user_id)) return setRelation("friend");
        const mine = requests.filter((r) => r.user_id === player.user_id);
        setRelation((mine.find((r) => r.direction === "incoming") ?? mine[0])?.direction ?? "none");
      })
      // The server handles every case, so offering "Add" is always safe.
      .catch(() => !stale && setRelation("none"));
    return () => {
      stale = true;
    };
  }, [player.user_id]);

  const add = async () => {
    if (!player.username) return;
    setBusy(true);
    onError(null);
    try {
      const result = await requestByUsername(player.username);
      if (result === "sent") setRelation("outgoing");
      else if (result === "accepted" || result === "already_friends") setRelation("friend");
      else onError("Couldn't add this player.");
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
    } catch (e) {
      onError(
        e instanceof Error && e.message.includes("Too many")
          ? "You've sent a lot of friend requests today. Try again tomorrow."
          : "Couldn't send that. Try again."
      );
    } finally {
      setBusy(false);
    }
  };

  if (!player.username) return null;
  const settled = relation === "friend" || relation === "outgoing";
  return (
    <button
      className={`${BUTTON} ${settled ? "bg-white/10 text-white/70" : "bg-zap text-ink"} ${
        busy || relation === null ? "opacity-60" : ""
      }`}
      disabled={busy || relation === null || settled}
      onClick={add}
      aria-label={SPOKEN[relation ?? "none"](player.display_name)}
    >
      {settled ? <FiCheck size={16} /> : <FiUserPlus size={16} />}
      {LABEL[relation ?? "none"]}
    </button>
  );
}

/** Removes a friend on the second tap, so a stray one can't. */
export function RemoveFriendButton({ player, disabled, onRemove }: { player: PlayerRef; disabled: boolean; onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <button
      className={`${BUTTON} ${sure ? "bg-rose-500 text-white" : "bg-white/10 text-rose-300"} ${disabled ? "opacity-60" : ""}`}
      disabled={disabled}
      onClick={() => (sure ? onRemove() : setSure(true))}
      aria-label={sure ? `Confirm removing ${player.display_name}` : `Remove ${player.display_name} as a friend`}
    >
      <FiUserMinus size={16} />
      {sure ? "Sure?" : "Remove"}
    </button>
  );
}
