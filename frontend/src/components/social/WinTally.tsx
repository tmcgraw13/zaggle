import type { Friend } from "@/lib/social";
import StreakFlame from "./StreakFlame";

/** Streak, daily wins and weekly wins as icons and numbers; anything still at zero is left out. */
export default function WinTally({ friend }: { friend: Friend }) {
  const { daily_wins, weekly_wins, streak } = friend;
  const wins = [
    { icon: "👑", value: daily_wins, text: daily_wins === 1 ? "daily win" : "daily wins" },
    { icon: "🏆", value: weekly_wins, text: weekly_wins === 1 ? "weekly win" : "weekly wins" },
  ].filter((w) => w.value > 0);
  if (wins.length === 0 && streak < 2) return null;
  return (
    <span className="flex items-center gap-2 text-xs">
      {streak > 1 && <StreakFlame days={streak} />}
      {wins.map((w) => (
        <span key={w.icon} role="img" aria-label={`${w.value} ${w.text}`} className="whitespace-nowrap">
          {w.icon} <b className="font-black tabular-nums">{w.value.toLocaleString()}</b>
        </span>
      ))}
    </span>
  );
}
