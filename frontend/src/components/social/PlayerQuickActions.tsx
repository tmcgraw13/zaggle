"use client";

import { useEffect, useState } from "react";
import { FiPlay, FiCheck, FiFlag, FiMoreHorizontal, FiUserMinus, FiUserPlus } from "react-icons/fi";
import { listFriendRequests, listFriends, removeFriend, requestByUsername, type FoundPlayer } from "@/lib/social";
import type { PlayerRef } from "./PlayerActions";
import { useChallenge } from "./useChallenge";
import { FRIENDS_CHANGED } from "./useFriendRequests";

type Relation = FoundPlayer["relation"];

const LABEL: Record<Relation, string> = { none: "Add", incoming: "Accept", outgoing: "Sent", friend: "Friends" };
const SPOKEN: Record<Relation, (name: string) => string> = {
  none: (name) => `Add ${name} as a friend`,
  incoming: (name) => `Accept ${name}'s friend request`,
  outgoing: (name) => `Friend request sent to ${name}`,
  friend: (name) => `You and ${name} are friends`,
};

const BUTTON = "flex w-[3.25rem] flex-shrink-0 flex-col items-center justify-center gap-1 rounded-2xl py-2 text-[11px] font-bold";

/** Flag button; the caller opens the report / block sheet. */
function ReportButton({ player, onClick }: { player: PlayerRef; onClick: () => void }) {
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

/**
 * The buttons for one player. The player details sit between the two action groups.
 * Mount on expanded rows, or on every row with `challenge="also"`.
 */
export default function PlayerQuickActions({
  player, knownFriend = false, challenge, more = false, onMore, onReport, onRemoved, disabled = false,
}: {
  player: PlayerRef;
  /** Skips looking up whether they're a friend. */
  knownFriend?: boolean;
  /** Offer friends a challenge: "only" in place of Remove and Report, "also" with those two behind a "…" button. */
  challenge?: "only" | "also";
  /** With "also": whether the "…" button is open, and what tapping it does. */
  more?: boolean;
  onMore?: () => void;
  onReport: () => void;
  onRemoved?: () => void;
  disabled?: boolean;
}) {
  const duel = useChallenge(player.user_id);
  const [error, setError] = useState<string | null>(null);
  const [relation, setRelation] = useState<Relation | null>(knownFriend ? "friend" : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (knownFriend) return setRelation("friend");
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
  }, [knownFriend, player.user_id]);

  const add = async () => {
    if (!player.username) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestByUsername(player.username);
      if (result === "sent") setRelation("outgoing");
      else if (result === "accepted" || result === "already_friends") setRelation("friend");
      else setError("Couldn't add this player.");
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("Too many")
          ? "You've sent a lot of friend requests today. Try again tomorrow."
          : "Couldn't send that. Try again."
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await removeFriend(player.user_id);
      setRelation("none");
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
      onRemoved?.();
    } catch {
      setError("Couldn't remove this friend. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const friend = relation === "friend";
  const settled = relation === "outgoing";
  const locked = disabled || busy || duel.busy;
  const canChallenge = friend && !!challenge && duel.available;
  const problem = error ?? duel.error;
  // Friends are rarely removed or reported, so the friends list tucks those away.
  const tucked = friend && challenge === "also";
  const manage = (
    <>
      {friend && <RemoveFriendButton player={player} disabled={locked} onRemove={remove} />}
      <ReportButton player={player} onClick={onReport} />
    </>
  );
  return (
    <>
      {!tucked && !(canChallenge && challenge === "only") && (
        <div className="relative z-[1] flex gap-1.5 mr-1.5">{manage}</div>
      )}
      {tucked && (
        <button
          className={`relative z-[1] order-2 ml-auto flex h-11 w-9 flex-shrink-0 items-center justify-center rounded-2xl ${
            more ? "bg-white/10 text-white" : "text-white/70"
          }`}
          onClick={onMore}
          aria-expanded={more}
          aria-label={`More options for ${player.display_name}`}
        >
          <FiMoreHorizontal size={20} />
        </button>
      )}
      {canChallenge && (
        <button
          className={`${BUTTON} relative z-[1] order-2 ${tucked ? "ml-1.5" : "ml-auto"} !w-[4.5rem] bg-zap text-ink disabled:opacity-60`}
          disabled={locked}
          onClick={duel.challenge}
          aria-label={`Challenge ${player.display_name}`}
        >
          <FiPlay size={16} className="fill-current" />
          Challenge
        </button>
      )}
      {tucked && more && (
        <div className="relative z-[1] order-3 flex w-full justify-end gap-1.5">{manage}</div>
      )}
      {!knownFriend && !friend && player.username && (
        <button
          className={`${BUTTON} order-2 ml-auto ${settled ? "bg-white/10 text-white/70" : "bg-zap text-ink"} disabled:opacity-60`}
          disabled={locked || relation === null || settled}
          onClick={add}
          aria-label={SPOKEN[relation ?? "none"](player.display_name)}
        >
          {settled ? <FiCheck size={16} /> : <FiUserPlus size={16} />}
          {LABEL[relation ?? "none"]}
        </button>
      )}
      {problem && <p className="order-3 w-full text-center text-sm text-rose-400" role="alert">{problem}</p>}
    </>
  );
}

/** Removes a friend on the second tap, so a stray one can't. */
function RemoveFriendButton({ player, disabled, onRemove }: { player: PlayerRef; disabled: boolean; onRemove: () => void }) {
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
