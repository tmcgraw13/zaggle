"use client";

import { useState } from "react";
import { FiPlay, FiX } from "react-icons/fi";
import CreateGame from "@/app/CreateGame";
import Sheet from "@/components/Sheet";
import { BADGES, useMyBadges } from "@/lib/badges";
import { useFlags } from "@/lib/flags";
import { useChallenge } from "./useChallenge";

/**
 * A player's badges in a list. Tapping one says what it's for and how to earn it.
 * With `friendId`, the challenge button there invites that friend.
 */
export default function BadgeButtons({ badges, name, isMe = false, friendId }: { badges?: string[]; name: string; isMe?: boolean; friendId?: string }) {
  const flags = useFlags();
  const [open, setOpen] = useState<string | null>(null);
  const known = (badges ?? []).filter((b) => BADGES[b]);
  if (!flags.badges || known.length === 0) return null;
  return (
    <span className="flex flex-shrink-0 items-center">
      {known.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => setOpen(key)}
          aria-label={`${BADGES[key].name} badge: see how to get it`}
          title={BADGES[key].name}
          className="p-1 active:scale-90 transition"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-r from-grape to-pink-500 text-xs" aria-hidden>
            {BADGES[key].icon}
          </span>
        </button>
      ))}
      {open && <BadgeSheet badge={open} name={name} isMe={isMe} friendId={friendId} onClose={() => setOpen(null)} />}
    </span>
  );
}

function BadgeSheet({ badge, name, isMe, friendId, onClose }: { badge: string; name: string; isMe: boolean; friendId?: string; onClose: () => void }) {
  const b = BADGES[badge];
  const live = useFlags().live_games;
  const invites = useFlags().room_invites;
  const mine = useMyBadges().includes(badge) || isMe;
  return (
    <Sheet onClose={onClose}>
      <div className="relative p-6 text-center">
        <button className="icon-btn w-9 h-9 absolute right-4 top-4" onClick={onClose} aria-label="Close">
          <FiX size={18} />
        </button>
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-grape to-pink-500 text-4xl shadow-lg" aria-hidden>
          {b.icon}
        </span>
        <h2 className="mt-4 text-2xl font-black">{b.name}</h2>
        <p className="mt-1 text-sm text-white/60">
          <span className="font-bold text-white">{isMe ? "You" : name}</span> {b.how[0].toLowerCase() + b.how.slice(1)}.
        </p>
        <p className="mt-4 mb-5 text-white/85">{mine ? (isMe ? "Up for another one?" : "You have this badge too. Up for another duel?") : b.invite}</p>
        {live && invites && friendId ? (
          <ChallengeFriend friendId={friendId} name={name} />
        ) : live ? (
          <CreateGame label="Challenge a friend" />
        ) : (
          <p className="text-sm text-white/50">Word duels are taking a break. Check back soon.</p>
        )}
      </div>
    </Sheet>
  );
}

function ChallengeFriend({ friendId, name }: { friendId: string; name: string }) {
  const { busy, error, challenge } = useChallenge(friendId);
  return (
    <>
      <button onClick={challenge} disabled={busy} className="btn-grape w-full">
        <FiPlay size={18} className="flex-shrink-0 fill-current" />
        <span className="truncate">{busy ? "Inviting…" : `Challenge ${name}`}</span>
      </button>
      {error && <p className="mt-2 text-center text-sm text-rose-400" role="alert">{error}</p>}
    </>
  );
}
