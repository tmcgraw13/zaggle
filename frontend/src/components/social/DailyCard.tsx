"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiChevronRight, FiZap } from "react-icons/fi";
import { dailyStatus, formatCountdown, leaderboard, nextDropAt, type DailyStatus } from "@/lib/social";
import { useFlags } from "@/lib/flags";
import { isAtRisk, URGENT_MS } from "@/lib/streaks";
import StreakFlame from "./StreakFlame";

/** Home-page card: today's challenge, your score or a nudge, friends who've played. */
export default function DailyCard() {
  const flags = useFlags();
  const [daily, setDaily] = useState<DailyStatus | null>(null);
  const [friendsPlayed, setFriendsPlayed] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    dailyStatus().then(setDaily).catch(() => setDaily(null));
    leaderboard("friends_today")
      .then((rows) => setFriendsPlayed(rows.filter((r) => r.played_today && !r.is_me).length))
      .catch(() => {});
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const msLeft = nextDropAt(new Date(now)).getTime() - now;
  const countdown = formatCountdown(msLeft);
  const done = daily?.played && !daily.in_progress;
  const atRisk = flags.wins_and_streaks && !!daily && isAtRisk(daily);
  const urgent = atRisk && msLeft < URGENT_MS;

  return (
    <Link
      href="/daily"
      className={`block w-full rounded-3xl p-4 border transition active:scale-[0.98] ${
        done ? "bg-white/[0.04] border-white/10" : "bg-gradient-to-br from-zap/20 to-grape/20 border-zap/40"
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${done ? "bg-white/10" : "bg-zap text-ink"}`}>
          <FiZap size={20} />
        </span>
        <span className="flex-1 min-w-0 text-left">
          <span className="block font-black">Daily challenge</span>
          <span
            className={`block text-xs ${
              urgent
                ? "text-rose-300 font-bold animate-urgent"
                : atRisk
                ? "text-orange-300 font-bold"
                : "text-white/55 truncate"
            }`}
          >
            {!daily
              ? "Same letters for everyone"
              : !daily.available
              ? `New letters in ${countdown}`
              : done
              ? `You scored ${daily.score}${daily.rank ? ` · #${daily.rank} of ${daily.players}` : ""} · next in ${countdown}`
              : atRisk
              ? `Your ${daily.streak}-day streak ends in ${countdown}`
              : friendsPlayed > 0
              ? `${friendsPlayed} ${friendsPlayed === 1 ? "friend has" : "friends have"} played. Your turn!`
              : daily.in_progress
              ? "You're mid-run. Jump back in!"
              : "Today's letters are in. One run, 60 seconds."}
          </span>
        </span>
        {daily &&
          daily.streak > 0 &&
          (flags.wins_and_streaks ? (
            <StreakFlame days={daily.streak} />
          ) : (
            <span className="text-sm font-black text-orange-300">🔥{daily.streak}</span>
          ))}
        <FiChevronRight className="text-white/40" />
      </div>
    </Link>
  );
}
