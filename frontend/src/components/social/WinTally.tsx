import type { Friend } from "@/lib/social";
import StreakFlame from "./StreakFlame";

/** Daily challenge streak (now and best ever), daily wins and weekly wins as icons and numbers; anything still at zero is left out. */
export default function WinTally({ friend }: { friend: Friend }) {
  const { daily_wins, weekly_wins, streak, best_streak } = friend;
  const wins = [
    { icon: "👑", value: daily_wins, text: daily_wins === 1 ? "daily win" : "daily wins" },
    { icon: "🏆", value: weekly_wins, text: weekly_wins === 1 ? "weekly win" : "weekly wins" },
  ].filter((w) => w.value > 0);
  // One day played isn't a streak yet, unless they've had a longer one.
  const hasStreak = best_streak > 1;
  if (wins.length === 0 && !hasStreak) return null;
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs">
      {hasStreak && (streak > 0 ? (
        <StreakFlame days={streak} best={best_streak} />
      ) : (
        <span role="img" aria-label={`No streak now, best ${best_streak} days`} className="whitespace-nowrap text-white/65">
          best <b className="font-black tabular-nums">{best_streak}</b>
        </span>
      ))}
      {wins.map((w) => (
        <span key={w.icon} role="img" aria-label={`${w.value} ${w.text}`} className="whitespace-nowrap">
          {w.icon} <b className="font-black tabular-nums">{w.value.toLocaleString()}</b>
        </span>
      ))}
    </span>
  );
}
