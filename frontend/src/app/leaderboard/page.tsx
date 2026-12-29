"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiRefreshCw } from "react-icons/fi";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import LeaderList from "@/components/social/LeaderList";
import Podium from "@/components/social/Podium";
import { useFlags } from "@/lib/flags";
import { dailyStatus, friendResults, leaderboard, leaderboardWinners, type LeaderRow, type Winner } from "@/lib/social";

type Tab = "today" | "week" | "friends";

const TABS: { id: Tab; label: string; blurb: string; prize?: string }[] = [
  { id: "today", label: "Today", blurb: "Everyone's score on today's challenge.", prize: "Finish the day #1 to win 1 💎" },
  { id: "week", label: "This week", blurb: "Everyone's daily scores added up, Monday 4am to Monday 4am ET.", prize: "Win 💎: 5 for 1st, 3 for 2nd, 1 for 3rd" },
  { id: "friends", label: "Friends", blurb: "You and friends who've played this week, ranked by total score." },
];

/** Who won the last finished day or week on this board. The page still works without them. */
async function lastWinners(tab: Tab): Promise<Winner[]> {
  try {
    if (tab === "friends") return (await friendResults())?.week ?? [];
    const winners = await leaderboardWinners();
    return (tab === "today" ? winners?.yesterday : winners?.week) ?? [];
  } catch {
    return [];
  }
}

export default function LeaderboardPage() {
  return (
    <Suspense fallback={null}>
      <Leaderboards />
    </Suspense>
  );
}

function Leaderboards() {
  const { status } = useAuth();
  const flags = useFlags();
  const params = useSearchParams();
  const initial = (params.get("tab") as Tab) || "today";
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initial) ? initial : "today");
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0); // so a slow answer for another tab is ignored
  const [canPlay, setCanPlay] = useState<boolean | null>(null); // off until known, so the button doesn't flash

  const load = useCallback(async () => {
    if (status !== "ready") return;
    const request = ++latest.current;
    setRows(null);
    setWinners([]);
    setError(null);
    // Each player gets one run a day; a run still in progress can be resumed.
    dailyStatus()
      .then((d) => setCanPlay(!d.played || d.in_progress))
      .catch(() => setCanPlay(true));
    try {
      const [board, last] = await Promise.all([leaderboard(tab), lastWinners(tab)]);
      if (request !== latest.current) return;
      setRows(board);
      setWinners(last);
    } catch (e) {
      if (request !== latest.current) return;
      setError(e instanceof Error ? e.message : "Couldn't load the leaderboard.");
      setRows([]);
    }
  }, [status, tab]);

  useEffect(() => {
    load();
  }, [load]);

  if (status !== "ready") {
    return (
      <div className="max-w-sm mx-auto px-5 py-10">
        {status === "loading" ? (
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : (
          <SignIn subtitle="Sign in to see the leaderboards." />
        )}
      </div>
    );
  }

  const current = TABS.find((t) => t.id === tab)!;
  // Nobody to compare with yet: no friends, or none who've played this week.
  const needsFriends = tab === "friends" && rows !== null && !error && !rows.some((r) => !r.is_me);

  return (
    <div className="max-w-md mx-auto px-4 pb-16 pt-5 space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-black">Leaderboards</h1>
        <button onClick={load} className="icon-btn" aria-label="Refresh">
          <FiRefreshCw size={16} className={rows === null ? "animate-spin" : ""} />
        </button>
      </header>

      <div className="flex gap-1 p-1 rounded-2xl bg-white/[0.04]">
        {TABS.map((t) => (
          <button
            key={t.id}
            aria-pressed={t.id === tab}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition ${
              tab === t.id ? "bg-zap text-ink" : "text-white/70"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="space-y-1 text-sm">
        <p className="text-white/70">{current.blurb}</p>
        {flags.diamonds && current.prize && <p className="font-bold text-sky-200">{current.prize}</p>}
      </div>

      {error && <p className="text-rose-400 text-sm">{error}</p>}
      {rows === null ? (
        <div className="mx-auto my-10 w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
      ) : (
        <>
        {flags.weekly_medals && (
          <Podium
            title={tab === "today" ? "Yesterday’s winner" : "Last week’s winners"}
            winners={winners}
            period={tab === "today" ? "yesterday" : "last week"}
            showDiamonds={flags.diamonds}
          />
        )}
        <LeaderList
          rows={rows}
          friendsList={tab === "friends"}
          onChanged={load}
          secondary={tab === "friends" ? (r) => (r.played_today ? `Today: ${r.today_score}` : "Not played today") : undefined}
          empty={tab === "today" ? "No scores yet today. Be the first!" : tab === "friends" ? "None of you have played this week yet." : "No scores yet this week."}
        />
        </>
      )}

      {needsFriends && (
        <Link href="/friends" className="btn-grape w-full">
          {flags.nudges ? "Nudge or add friends" : "Add friends to compete"}
        </Link>
      )}
      {canPlay !== null && (
        <Link href="/daily" className={canPlay ? "btn-zap w-full" : "btn-ghost w-full"}>
          {canPlay ? "Play today’s challenge" : "See my daily results"}
        </Link>
      )}
    </div>
  );
}
