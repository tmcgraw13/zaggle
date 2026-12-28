import type { MyStats } from "@/lib/social";
import StreakFlame from "./StreakFlame";

/** Daily challenge streak (now and best ever), daily wins and weekly wins as icons and numbers; anything still at zero is left out. */
export default function WinTally({ player }: { player: MyStats }) {
  const { daily_wins, weekly_wins, streak, best_streak } = player;
  // One day played isn't a streak yet, unless they've had a longer one.
  const hasStreak = best_streak > 1;
  if (!daily_wins && !weekly_wins && !hasStreak) return null;
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs">
      {hasStreak && <StreakFlame days={streak} best={best_streak} />}
      <Wins icon="👑" count={daily_wins} label="daily win" />
      <WeeklyWins count={weekly_wins} />
    </span>
  );
}

/** Weeks a player beat all of their own friends; nothing until their first. */
export function WeeklyWins({ count }: { count?: number | null }) {
  return <Wins icon="🏆" count={count} label="weekly win" />;
}

function Wins({ icon, count, label }: { icon: string; count?: number | null; label: string }) {
  if (!count) return null;
  return (
    <span role="img" aria-label={`${count} ${label}${count === 1 ? "" : "s"}`} className="whitespace-nowrap">
      {icon} <b className="font-black tabular-nums">{count.toLocaleString()}</b>
    </span>
  );
}
