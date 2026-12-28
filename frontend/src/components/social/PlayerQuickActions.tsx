"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFlags } from "@/lib/flags";
import { inviteToRoom } from "@/lib/roomInvites";
import { createRoom, leaveRoom } from "@/lib/rooms";
import { FiPlay, FiCheck, FiFlag, FiUserMinus, FiUserPlus } from "react-icons/fi";
import { listFriendRequests, listFriends, removeFriend, requestByUsername, type FoundPlayer } from "@/lib/social";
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

/** Mount on expanded rows. The player details sit between the two action groups. */
export default function PlayerQuickActions({
  player, friendsList = false, onReport, onRemoved, disabled = false,
}: {
  player: PlayerRef;
  friendsList?: boolean;
  onReport: () => void;
  onRemoved?: () => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const flags = useFlags();
  const [error, setError] = useState<string | null>(null);
  const [relation, setRelation] = useState<Relation | null>(friendsList ? "friend" : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (friendsList) return;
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
  }, [friendsList, player.user_id]);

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

  const challenge = async () => {
    setBusy(true);
    setError(null);
    let code: string | undefined;
    try {
      code = await createRoom();
      const [invite] = await inviteToRoom(code, player.user_id);
      if (invite?.result === "ok" || invite?.result === "already_in" || invite?.result === "already_invited") {
        router.push(`/room?code=${code}`);
        return;
      }
      setError(invite?.result === "wait" ? "Wait 30 seconds before challenging them again." : "Couldn't invite this friend.");
    } catch {
      setError("Couldn't start a challenge. Try again.");
    }
    if (code) void leaveRoom(code).catch(() => {});
    setBusy(false);
  };

  const friend = relation === "friend";
  const settled = relation === "outgoing";
  const locked = disabled || busy;
  return (
    <>
      <div className="relative z-[1] flex gap-1.5 mr-1.5">
        {friend && <RemoveFriendButton player={player} disabled={locked} onRemove={remove} />}
        <ReportButton player={player} onClick={onReport} />
      </div>
      {friendsList && friend && flags.live_games && flags.room_invites && (
        <button
          className={`${BUTTON} relative z-[1] order-2 ml-auto !w-[4.5rem] bg-zap text-ink disabled:opacity-60`}
          disabled={locked}
          onClick={challenge}
          aria-label={`Challenge ${player.display_name}`}
        >
          <FiPlay size={16} className="fill-current" />
          Challenge
        </button>
      )}
      {!friendsList && !friend && player.username && (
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
      {error && <p className="order-3 w-full text-center text-sm text-rose-400" role="alert">{error}</p>}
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
