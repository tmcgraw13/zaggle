"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowRight, FiCheckCircle, FiZap } from "react-icons/fi";
import { dailyStatus, formatCountdown, leaderboard, nextDropAt, type DailyStatus } from "@/lib/social";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFlags } from "@/lib/flags";
import { isAtRisk } from "@/lib/streaks";

export default function DailyCard() {
  const { status, profile } = useAuth();
  const flags = useFlags();
  const [daily, setDaily] = useState<DailyStatus | null>(null);
  const [friendsPlayed, setFriendsPlayed] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setDaily(null);
    setFriendsPlayed(0);
    if (status !== "ready") return;
    let stale = false;
    let drop = nextDropAt().getTime();
    const load = () => {
      if (document.hidden) return;
      drop = nextDropAt().getTime();
      setNow(Date.now());
      dailyStatus().then((s) => { if (!stale) setDaily(s); }).catch(() => {});
      leaderboard("friends_today").then((rows) => {
        if (!stale) setFriendsPlayed(rows.filter((r) => r.played_today && !r.is_me).length);
      }).catch(() => {});
    };
    load();
    const timer = setInterval(() => {
      if (Date.now() >= drop) load();
      else setNow(Date.now());
    }, 30_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      stale = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [status, profile?.id]);

  const countdown = formatCountdown(nextDropAt(new Date(now)).getTime() - now);
  const done = daily?.played && !daily.in_progress;
  const atRisk = flags.wins_and_streaks && daily && isAtRisk(daily);
  let hint = "One run · Same letters for everyone";
  if (daily?.in_progress) hint = "Your clock is running";
  else if (done) hint = `${daily.score} pts${daily.rank ? ` · #${daily.rank} of ${daily.players}` : ""} · Next in ${countdown}`;
  else if (daily && !daily.available) hint = "New letters coming soon";
  else if (atRisk) hint = `Keep your ${daily.streak}-day streak · ${countdown} left`;
  else if (friendsPlayed) hint = `${friendsPlayed} ${friendsPlayed === 1 ? "friend has" : "friends have"} played today`;
  return (
    <Link href="/daily" className="mode-button mode-daily">
      {done ? <FiCheckCircle className="mode-icon" /> : <FiZap className="mode-icon fill-current" />}
      <span className="flex-1">
        <strong>{done ? "Daily results" : daily?.in_progress ? "Resume daily" : "Daily challenge"}</strong>
        <small>{hint}</small>
      </span>
      {daily && daily.streak > 0 && !atRisk ? (
        <span className="rounded-full bg-ink/10 px-2 py-1 text-sm font-black whitespace-nowrap" aria-label={`${daily.streak}-day streak`}>
          🔥 {daily.streak}
        </span>
      ) : <FiArrowRight size={22} />}
    </Link>
  );
}
