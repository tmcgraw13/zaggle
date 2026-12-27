"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiRefreshCw } from "react-icons/fi";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import LeaderList from "@/components/social/LeaderList";
import { dailyStatus, leaderboard, listFriends, type LeaderRow } from "@/lib/social";

type Tab = "today" | "week" | "friends";

const TABS: { id: Tab; label: string; blurb: string }[] = [
  { id: "today", label: "Today", blurb: "Everyone's score on today's challenge." },
  { id: "week", label: "This week", blurb: "Everyone's daily scores added up, Monday 4am to Monday 4am ET. Miss a day and it counts as 0." },
  { id: "friends", label: "Friends", blurb: "You and your friends, ranked by this week's total." },
];

export default function LeaderboardPage() {
  return (
    <Suspense fallback={null}>
      <Leaderboards />
    </Suspense>
  );
}

function Leaderboards() {
  const { status } = useAuth();
  const params = useSearchParams();
  const initial = (params.get("tab") as Tab) || "today";
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initial) ? initial : "today");
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canPlay, setCanPlay] = useState<boolean | null>(null); // off until known, so the button doesn't flash

  // Friends have their own options on the Friends page, so only other players are tappable here.
  const [friendIds, setFriendIds] = useState<Set<string> | null>(null); // null until known

  const load = useCallback(async () => {
    if (status !== "ready") return;
    setRows(null);
    setError(null);
    // Each player gets one run a day; a run still in progress can be resumed.
    dailyStatus()
      .then((d) => setCanPlay(!d.played || d.in_progress))
      .catch(() => setCanPlay(true));
    listFriends()
      .then((f) => setFriendIds(new Set(f.map((x) => x.user_id))))
      .catch(() => setFriendIds((ids) => ids ?? new Set())); // unknown: keep the row actions available
    try {
      setRows(await leaderboard(tab));
    } catch (e) {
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
  const friendsOnlyMe = tab === "friends" && rows !== null && rows.length <= 1;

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
      <p className="text-white/70 text-sm">{current.blurb}</p>

      {error && <p className="text-rose-400 text-sm">{error}</p>}
      {rows === null ? (
        <div className="mx-auto my-10 w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
      ) : (
        <LeaderList
          rows={rows}
          canOpen={(r) => tab !== "friends" && !!friendIds && !friendIds.has(r.user_id)}
          onChanged={load}
          secondary={tab === "friends" ? (r) => (r.played_today ? `Today: ${r.today_score}` : "Not played today") : undefined}
          empty={tab === "today" ? "No scores yet today. Be the first!" : "No scores yet this week."}
        />
      )}

      {friendsOnlyMe && (
        <Link href="/friends" className="btn-grape w-full">
          Add friends to compete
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
