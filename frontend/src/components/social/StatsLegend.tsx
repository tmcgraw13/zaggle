import { useFlags } from "@/lib/flags";
import { DIAMONDS_COLOR } from "./Diamonds";
import { ROOM_BATTLES_COLOR } from "./RoomBattles";

/** Explains the icons on each friend's row. */
export default function StatsLegend() {
  const flags = useFlags();
  const rows: { icon: string; name: string; text: string; pill?: string }[] = [
    ...(flags.diamonds
      ? [{ icon: "💎", pill: DIAMONDS_COLOR, name: "Diamonds", text: "Against everyone on Zaggle: 1 for winning a day, and 5, 3 or 1 for finishing the week 1st, 2nd or 3rd." }]
      : []),
    ...(flags.wins_and_streaks
      ? [
          { icon: "🔥", name: "Streak", text: "Days in a row they've played the daily challenge. “Best” is their longest ever." },
          { icon: "👑", name: "Daily wins", text: "Days they beat all of their own friends." },
          { icon: "🏆", name: "Weekly wins", text: "Weeks they beat all of their own friends." },
        ]
      : []),
    ...(flags.badges
      ? [{ icon: "⚔️", pill: ROOM_BATTLES_COLOR, name: "Room battles", text: "Rounds they've played against others in game rooms." }]
      : []),
    ...(flags.weekly_medals
      ? [{ icon: "🥇🥈🥉", name: "Medals", text: "Last week's top three among you and your friends. New ones every Monday at 4am ET." }]
      : []),
  ];
  return (
    <dl id="stats-legend" className="ny-solid space-y-2.5 rounded-2xl border border-white/10 bg-ink-700/90 p-3.5 text-sm">
      {rows.map((r) => (
        <div key={r.name} className="flex items-start gap-3">
          <dt className="w-14 flex-shrink-0 whitespace-nowrap text-center leading-5">
            <span aria-hidden className={r.pill ? `rounded-full px-2 py-0.5 text-xs ${r.pill}` : ""}>{r.icon}</span>
            <span className="sr-only">{r.name}</span>
          </dt>
          <dd className="min-w-0 flex-1 leading-snug text-white/75">
            <b className="text-white" aria-hidden>{r.name}.</b> {r.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}
