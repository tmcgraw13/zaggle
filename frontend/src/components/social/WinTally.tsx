import type { Friend } from "@/lib/social";
import StreakFlame from "./StreakFlame";

/**
 * Streak, daily wins and weekly wins; anything still at zero is left out.
 * `compact` is icons and numbers only, for a line shared with other things.
 */
export default function WinTally({ friend, compact = false }: { friend: Friend; compact?: boolean }) {
  const { daily_wins, weekly_wins, best_streak, streak } = friend;
  const wins = [
    { icon: "👑", value: daily_wins, text: daily_wins === 1 ? "daily win" : "daily wins" },
    { icon: "🏆", value: weekly_wins, text: weekly_wins === 1 ? "weekly win" : "weekly wins" },
  ].filter((w) => w.value > 0);
  if (compact) {
    if (wins.length === 0 && streak < 2) return null;
    return (
      <span className="ml-auto flex items-center gap-2 text-xs">
        {streak > 1 && <StreakFlame days={streak} />}
        {wins.map((w) => (
          <span key={w.icon} role="img" aria-label={`${w.value} ${w.text}`} className="whitespace-nowrap">
            {w.icon} <b className="font-black tabular-nums">{w.value.toLocaleString()}</b>
          </span>
        ))}
      </span>
    );
  }
  if (wins.length === 0 && best_streak < 2) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 text-xs font-semibold text-white/55">
      {streak > 1 ? (
        <StreakFlame days={streak} best={best_streak} showName />
      ) : (
        best_streak > 1 && <span className="whitespace-nowrap">Best streak {best_streak}</span>
      )}
      {wins.map((w) => (
        <span key={w.icon} className="rounded-full bg-white/[0.06] px-2 py-0.5 whitespace-nowrap">
          <span aria-hidden>{w.icon}</span>{" "}
          <b className="font-black text-white tabular-nums">{w.value.toLocaleString()}</b> {w.text}
        </span>
      ))}
    </div>
  );
}
