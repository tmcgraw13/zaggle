"use client";

import { useState } from "react";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import { useFlags } from "@/lib/flags";
import type { Friend, MyStats } from "@/lib/social";
import Diamonds from "./Diamonds";
import FriendActions from "./FriendActions";
import Medal from "./Medal";
import NudgeButton from "./NudgeButton";
import RoomBattles from "./RoomBattles";
import WinTally from "./WinTally";

type Place = 1 | 2 | 3;

/** One friend on the Friends page: who they are and their buttons, then their scores. */
export default function FriendRow({ friend: f, place, disabled, onReport, onRemoved }: {
  friend: Friend;
  /** Their medal from last week, if they got one. */
  place?: Place;
  disabled: boolean;
  onReport: () => void;
  onRemoved: () => void;
}) {
  const flags = useFlags();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="ny-solid rounded-2xl border border-white/10 bg-ink-700/90 py-1.5 pl-3 pr-2">
      <PlayerStats
        player={f}
        place={place}
        actions={<FriendActions friend={f} disabled={disabled} onReport={onReport} onRemoved={onRemoved} onError={setError} />}
        nudge={flags.nudges && !f.played_today && (
          <NudgeButton friendId={f.user_id} nudged={f.nudged_today} name={f.display_name} />
        )}
      />
      {error && <p className="py-1 text-center text-sm text-rose-400" role="alert">{error}</p>}
    </div>
  );
}

/** The signed-in player's own row, above their friends. */
export function MyRow({ me, place }: { me: MyStats; place?: Place }) {
  return (
    <div className="ny-solid rounded-2xl border border-zap/50 bg-ink-700/90 bg-gradient-to-r from-zap/15 to-zap/5 py-2 pl-3 pr-2">
      <PlayerStats player={me} place={place} isMe />
    </div>
  );
}

function PlayerStats({ player: p, place, isMe = false, actions, nudge }: {
  player: MyStats;
  place?: Place;
  isMe?: boolean;
  actions?: React.ReactNode;
  /** Takes the place of today's score while there isn't one. */
  nudge?: React.ReactNode;
}) {
  const flags = useFlags();
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-9 h-9 flex-shrink-0">
        <PlayerIcon icon={p.icon} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {place && <Medal place={place} />}
          <p className="flex min-w-0 flex-1 items-baseline gap-1.5">
            <span className={`truncate font-bold ${isMe ? "min-w-0" : "max-w-full flex-shrink-0"}`}>
              {p.display_name}
              {!flags.wins_and_streaks && p.streak > 1 && (
                <span className="ml-1.5 text-xs text-orange-300">🔥{p.streak}</span>
              )}
            </span>
            {isMe ? (
              <span className="flex-shrink-0 text-xs font-black text-zap">YOU</span>
            ) : (
              <span className="min-w-0 truncate text-xs text-white/65">@{p.username}</span>
            )}
          </p>
          {actions}
        </div>
        <div className="mt-1 flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1 pr-1 text-sm">
          {nudge || <Score value={p.played_today ? p.today_score : "–"} label="today" />}
          <Score value={p.week_score} label="week" />
          <span className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
            {flags.diamonds && <Diamonds count={p.diamonds} />}
            {flags.wins_and_streaks && <WinTally player={p} />}
            {flags.badges && <RoomBattles count={p.room_battles} />}
          </span>
        </div>
      </div>
    </div>
  );
}

function Score({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5 flex-row-reverse">
      <span className="block font-black tabular-nums leading-none">{value}</span>
      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/65">{label}</span>
    </span>
  );
}
