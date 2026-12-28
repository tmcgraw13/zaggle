"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FiAward, FiBookOpen, FiClock, FiUsers, FiZap } from "react-icons/fi";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import LeaderList from "@/components/social/LeaderList";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import PlayerActionPanel from "@/app/room/(game-components)/PlayerActionPanel";
import { dailyEngine } from "@/app/room/(game-components)/engines";
import {
  inviteCode,
  dailyPlay,
  dailyStatus,
  formatCountdown,
  leaderboard,
  nextDropAt,
  type DailyRun,
  type DailyStatus,
  type LeaderRow,
} from "@/lib/social";
import type { Player } from "@/models/player";
import { logEvent } from "@/lib/events";
import { useFlags } from "@/lib/flags";
import { isAtRisk, nextTier, streakTier, URGENT_MS } from "@/lib/streaks";
import StreakFlame from "@/components/social/StreakFlame";
import NudgeButton from "@/components/social/NudgeButton";
import { hasPracticed, markPracticed } from "@/lib/practice";
import { enablePush, pushState, type PushState } from "@/lib/push";

import { InviteBanner, Rivalries, ShareDaily, useDailyFriends } from "./DailyFriends";

type Phase = "loading" | "intro" | "playing" | "done";

/**
 * The daily challenge: same letters for everyone, one 60-second run per day,
 * played whenever you like before the next 4am drop. The daily-play function
 * deals the tiles and scores every word.
 */
export default function DailyPage() {
  const { status, profile } = useAuth();
  const [phase, setPhase] = useState<Phase>("loading");
  const [daily, setDaily] = useState<DailyStatus | null>(null);
  const [friendsToday, setFriendsToday] = useState<LeaderRow[]>([]);
  const [run, setRun] = useState<DailyRun | null>(null);
  const [startTime, setStartTime] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const flags = useFlags();
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => setInvite(inviteCode()), []);
  const social = useDailyFriends(status === "ready" && flags.daily_friends && phase !== "playing", invite, daily?.day, phase === "done");

  const refresh = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([dailyStatus(), leaderboard("friends_today")]);
      setError(null);
      setDaily(s);
      setFriendsToday(f);
      return s;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load today's challenge.");
      return null;
    }
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    refresh().then((s) => {
      if (!s) return setPhase("intro");
      setPhase(s.played && !s.in_progress ? "done" : "intro");
    });
  }, [status, refresh]);

  useEffect(() => {
    if (status !== "ready" || phase !== "done") return;
    let stale = false;
    const check = async () => {
      if (document.hidden || stale) return;
      const s = await refresh();
      if (!stale && s && (!s.played || s.in_progress)) setPhase("intro");
    };
    document.addEventListener("visibilitychange", check);
    const timer = setTimeout(check, nextDropAt().getTime() - Date.now() + 1000);
    return () => {
      stale = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [phase, status, refresh]);

  // Reset the results scroll position when switching between challenge phases.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [phase]);

  const begin = async () => {
    setStarting(true);
    setError(null);
    try {
      const r = await dailyPlay({ action: "start" });
      if (!r.run_id) throw new Error(r.error ?? "Couldn't start");
      if (r.finished) {
        await refresh();
        setPhase("done");
        return;
      }
      // Line the on-screen clock up with the server's, whatever the phone's clock says.
      const elapsed = Date.parse(r.server_now) - Date.parse(r.started_at);
      setStartTime(new Date(Date.now() - elapsed).toISOString());
      setRun(r);
      setPhase("playing");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start today's challenge.");
    } finally {
      setStarting(false);
    }
  };

  const finish = useCallback(() => {
    // Give the server a beat to take the last word, then show the results.
    setTimeout(async () => {
      const s = await refresh();
      if (s?.score != null) logEvent("game_finished", { mode: "daily", score: s.score });
      setPhase(s && !s.played ? "intro" : "done");
    }, 1200);
  }, [refresh]);

  if (status !== "ready") {
    return (
      <div className="max-w-md mx-auto px-4 py-8">
        {status === "loading" ? (
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : (
          <>
            <Header title={invite ? "You’ve been challenged!" : "Ready to play?"} sub="One free run a day. Same letters for everyone." />
            <div className="glass p-5 mt-6">
              <SignIn subtitle="Your account saves your score, rank and streak." />
            </div>
            {flags.practice_round && status === "signed-out" && (
              <Link href={invite ? `/practice?invite=${invite}` : "/practice"} className="practice-link !mt-4">
                <FiBookOpen /> Practice without signing in
              </Link>
            )}
          </>
        )}
      </div>
    );
  }

  if (phase === "playing" && run && profile) {
    return <DailyRound run={run} startTime={startTime} name={profile.display_name} icon={profile.icon} onDone={finish} />;
  }

  if (phase === "loading" || !daily) {
    return (
      <div className="h-full flex items-center justify-center">
        {error ? (
          <div className="px-6 text-center space-y-4">
            <p role="alert" className="text-rose-300 text-sm">{error}</p>
            <button className="btn-ghost" onClick={async () => {
              const result = await refresh();
              if (result) setPhase(result.played && !result.in_progress ? "done" : "intro");
            }}>Try again</button>
          </div>
        ) : (
          <div className="w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        )}
      </div>
    );
  }

  const refreshFriends = () => {
    social.reload();
    refresh();
  };

  return (
    <div ref={top} className="max-w-md mx-auto px-4 pb-16 pt-5 space-y-5">
      {social.data?.invitation && <InviteBanner data={social.data} refresh={refreshFriends} />}
      {social.failed && <button className="btn-ghost w-full" onClick={social.reload}>Retry friend comparison</button>}
      {phase === "done" ? (
        <Results social={social} daily={daily} friends={friendsToday} refreshFriends={refreshFriends} />
      ) : !daily.available ? (
        <NotReady />
      ) : (
        <Intro social={social} invite={invite} daily={daily} friends={friendsToday} refreshFriends={refreshFriends} onStart={begin} starting={starting} />
      )}
      {error && <p className="text-rose-400 text-sm text-center">{error}</p>}
    </div>
  );
}

// ------------------------------------------------------------ the round
function DailyRound({
  run,
  startTime,
  name,
  icon,
  onDone,
}: {
  run: DailyRun;
  startTime: string;
  name: string;
  icon: string;
  onDone: () => void;
}) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // One engine per run; it reports every server update back here.
  const engine = useMemo(
    () => dailyEngine(run.run_id, () => onDoneRef.current()),
    [run]
  );

  const player: Player = useMemo(
    () => ({
      username: name,
      score: run.score,
      hand: run.hand,
      next: run.next,
      words: run.words,
      word_history: run.words.map((w) => w.word),
      isLeader: false,
      icon,
      combo: run.combo,
      max_combo: run.max_combo,
    }),
    [run, name, icon]
  );

  return (
    <div className="h-full">
      <PlayerActionPanel
        player={player}
        gameCode={`daily-${run.challenge_date}`}
        startTime={startTime}
        engine={engine}
        timeUpNote="Checking your score…"
      />
    </div>
  );
}

// ------------------------------------------------------------ screens
function Header({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="text-center">
      <p className="chip bg-zap/15 text-zap mx-auto">
        <FiZap size={12} /> DAILY CHALLENGE
      </p>
      <h1 className="text-3xl font-black mt-3">{title}</h1>
      <p className="text-white/75 text-sm mt-1">{sub}</p>
    </header>
  );
}

function NextDrop() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{formatCountdown(nextDropAt(new Date(now)).getTime() - now)}</span>;
}

/** Your streak before a run: a warning if it's about to end, and how far the next flame is. */
function StreakStatus({ daily }: { daily: DailyStatus }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const msLeft = nextDropAt(new Date(now)).getTime() - now;
  const atRisk = isAtRisk(daily);
  const next = nextTier(daily.streak);
  const toGo = next ? next.days - daily.streak : 0;
  return (
    <div className="flex items-center gap-3 pt-1">
      <StreakFlame days={daily.streak} />
      <div className="text-sm">
        <p
          className={`font-bold ${
            atRisk && msLeft < URGENT_MS ? "text-rose-300 animate-urgent" : "text-orange-300"
          }`}
        >
          {atRisk
            ? `Your ${daily.streak}-day streak ends in ${formatCountdown(msLeft)}`
            : `${daily.streak}-day streak. Keep it going!`}
        </p>
        {next && (
          <p className="text-white/45 text-xs">
            {toGo} more {toGo === 1 ? "day" : "days"} to {next.name}
          </p>
        )}
      </div>
    </div>
  );
}

function NotReady() {
  return (
    <>
      <Header title="Almost ready" sub="Today's letters haven't dropped yet." />
      <div className="glass !rounded-3xl p-6 text-center">
        <p className="text-white/50 text-sm">New letters every day at 4am Eastern</p>
        <p className="text-4xl font-black mt-2">
          <NextDrop />
        </p>
      </div>
    </>
  );
}

function Intro({
  social,
  invite,
  daily,
  friends,
  refreshFriends,
  onStart,
  starting,
}: {
  daily: DailyStatus;
  friends: LeaderRow[];
  refreshFriends: () => void;
  social: ReturnType<typeof useDailyFriends>;
  invite: string | null;
  onStart: () => void;
  starting: boolean;
}) {
  const played = friends.filter((f) => f.played_today && !f.is_me);
  const nudge = useNudge();
  const flags = useFlags();
  // Someone who has never played a daily, on a device that hasn't practiced.
  const [practiced, setPracticed] = useState(true);
  useEffect(() => setPracticed(hasPracticed()), []);
  const suggestPractice = flags.practice_round && !practiced && daily.best_streak === 0 && !daily.in_progress;
  return (
    <>
      <Header
        title={daily.in_progress ? "Your clock is running" : "Today’s letters are in"}
        sub={daily.players > 0
          ? `${daily.players} ${daily.players === 1 ? "player has" : "players have"} played today`
          : "Be the first to set a score today"}
      />
      <section className="glass p-5 space-y-4">
        {!daily.in_progress && (
          <div className="space-y-3">
            <Rule n={<FiClock />} text="One 60-second run. Everyone gets the same letters." />
            <Rule n="A" text="Spell words of 3+ letters. Used tiles refill as you play." />
            <Rule n="★" wild text="Use a star for any letter. It scores zero." />
            <Rule n={<FiZap />} text="Play again within 8 seconds to earn up to 3× points." />
          </div>
        )}
        {daily.streak > 0 && (flags.wins_and_streaks ? <StreakStatus daily={daily} /> :
          <p className="text-sm text-orange-300 font-bold">🔥 {daily.streak}-day streak</p>)}
        <button onClick={() => { if (suggestPractice) markPracticed(); onStart(); }} disabled={starting}
          className="btn-zap w-full text-lg">
          {starting ? "Dealing…" : daily.in_progress ? "Resume my run" : "Start my 60 seconds"}
        </button>
        {flags.practice_round && !daily.in_progress && (
          <Link href={invite ? `/practice?invite=${invite}` : "/practice"} className="practice-link">
            <FiBookOpen /> {suggestPractice ? "First time? Try practice first" : "Warm up in practice"}
          </Link>
        )}
      </section>

      {social.data && <Rivalries data={social.data} daily={daily} reload={social.reload} />}

      {friends.length > 1 ? (
        <section className="space-y-2">
          <h2 className="label">
            Friends today {played.length > 0 && <span className="text-white/40">· {played.length} played</span>}
          </h2>
          <LeaderList friendsList onChanged={refreshFriends} rows={friends} pendingLabel="not played yet" pendingAction={nudge} />
        </section>
      ) : (
        <Link href="/friends" className="btn-ghost w-full">
          <FiUsers size={16} /> Add friends to compete
        </Link>
      )}
    </>
  );
}

function Rule({ n, text, wild }: { n: React.ReactNode; text: string; wild?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`w-7 h-7 flex-shrink-0 flex items-center justify-center text-sm font-black ${wild ? "rounded-lg bg-grape" : "rounded-full bg-white/10"}`}
      >{n}</span>
      <span className="text-white/85 text-[15px] leading-snug font-medium">{text}</span>
    </div>
  );
}

function Results({ daily, friends, social, refreshFriends }: { refreshFriends: () => void; daily: DailyStatus; friends: LeaderRow[]; social: ReturnType<typeof useDailyFriends> }) {
  const { profile } = useAuth();
  const nudge = useNudge();
  const flags = useFlags();
  const fancyStreaks = flags.wins_and_streaks;
  const showInvite = flags.daily_friends && !social.failed;
  const tier = streakTier(daily.streak);

  return (
    <>
      <header className="flex items-center justify-between gap-1">
        <h1 className="text-xl font-black">Daily results</h1>
        <p className="text-white/75 text-sm flex items-center gap-1.5">
          <FiClock /> Next in <b className="text-white"><NextDrop /></b>
        </p>
      </header>
      <section className="daily-score glass p-4 text-center">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex gap-3 items-center">
            <div className="w-14 h-14 max-[359px]:hidden">
              <PlayerIcon icon={profile?.icon} />
            </div>
            <div className="text-left">
              <p className="text-5xl font-black tabular-nums text-zap">{daily.score ?? 0}</p>
              <p className="label !mb-0">points</p>
            </div>
          </div>
          {daily.best_word && (
            <div className="min-w-0">
              <p className="label">Best word</p>
              <div className="flex justify-center gap-0.5">
                {daily.best_word.toUpperCase().split("").map((c, i) =>
                  <span key={i} className="ztile !rounded-md w-5 h-6 min-[380px]:w-6 min-[380px]:h-7">{c}</span>)}
              </div>
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 mt-4 border-y border-white/10 divide-x divide-white/10">
          <Stat value={daily.rank ? `#${daily.rank}` : "–"} label={`of ${daily.players}`} />
          <Stat value={daily.words.length} label="words" />
          <Stat value={daily.streak && fancyStreaks ? <StreakFlame days={daily.streak} /> : daily.streak} label="day streak" />
        </div>
        {fancyStreaks && daily.best_streak > 1 && (
          <p className="text-sm text-white/75 mt-3">
            {tier.name && <span className="font-black text-orange-300">{tier.name} · </span>}
            {daily.streak >= daily.best_streak ? "You’re on your best streak!" : `Best streak · ${daily.best_streak} days`}
          </p>
        )}
      </section>

      {showInvite && (social.data?.code
        ? <ShareDaily daily={daily} code={social.data.code} />
        : <button className="btn-zap w-full" disabled>Preparing challenge…</button>)}
      {social.data && <Rivalries data={social.data} daily={daily} reload={social.reload} />}

      <section className="space-y-2">
        <h2 className="label">You vs friends today</h2>
        {friends.length > 1 ? (
          <LeaderList friendsList onChanged={refreshFriends} rows={friends} pendingLabel="not played yet" pendingAction={nudge} />
        ) : (
          <Link href="/friends" className="btn-grape w-full">
            <FiUsers size={16} /> Add friends to compare scores
          </Link>
        )}
      </section>

      <ReminderOptIn />

      <div className={showInvite ? "grid" : "grid grid-cols-2 gap-2"}>
        <Link href="/leaderboard" className="btn-ghost !px-2">
          <FiAward size={16} /> Leaderboards
        </Link>
        {!showInvite && <ShareDaily daily={daily} />}
      </div>

      {daily.words.length > 0 && (
        <details className="text-sm">
          <summary className="text-white/80 font-semibold cursor-pointer py-2">Your words and points</summary>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {daily.words.map((w, i) => (
              <span key={i} className="chip bg-white/[0.06] text-white/80">
                {w.word.toUpperCase()} <span className="text-zap">{w.points}</span>
              </span>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="py-2">
      <p className="text-xl font-black tabular-nums">{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/70">{label}</p>
    </div>
  );
}

/** Nudge buttons for friends who haven't played, when the nudges flag is on. */
function useNudge() {
  const flags = useFlags();
  if (!flags.nudges) return undefined;
  return function NudgeAction(row: LeaderRow) {
    return <NudgeButton friendId={row.user_id} nudged={false} name={row.display_name} />;
  };
}

/**
 * In the app, offer a reminder for tomorrow's letters right after a run, when
 * the player is most likely to say yes (and only if reminders are switched on).
 */
function ReminderOptIn() {
  const flags = useFlags();
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);
  if (!(flags.daily_reminders || flags.streak_reminders) || state !== "prompt") return null;
  return (
    <button onClick={() => enablePush().then(setState).catch(() => setState("prompt"))} className="btn-grape w-full">
      {flags.daily_reminders ? "🔔 Remind me when new letters drop" : "🔔 Warn me before my streak ends"}
    </button>
  );
}
