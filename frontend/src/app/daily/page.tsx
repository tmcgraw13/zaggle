"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FiAward, FiShare2, FiUsers, FiZap } from "react-icons/fi";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import LeaderList from "@/components/social/LeaderList";
import PlayerActionPanel from "@/app/room/(game-components)/PlayerActionPanel";
import { dailyEngine } from "@/app/room/(game-components)/engines";
import {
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

  const refresh = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([dailyStatus(), leaderboard("friends_today")]);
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
      setPhase("done");
    }, 1200);
  }, [refresh]);

  if (status !== "ready") {
    return (
      <div className="max-w-sm mx-auto px-5 py-10">
        {status === "loading" ? (
          <div className="mx-auto w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        ) : (
          <SignIn subtitle="Sign in to play today's challenge." />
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
          <p className="text-rose-400 text-sm px-6 text-center">{error}</p>
        ) : (
          <div className="w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 pb-16 pt-4 space-y-6">
      {phase === "done" ? (
        <Results daily={daily} friends={friendsToday} />
      ) : !daily.available ? (
        <NotReady />
      ) : (
        <Intro daily={daily} friends={friendsToday} onStart={begin} starting={starting} />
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
      <p className="text-white/50 text-sm mt-1">{sub}</p>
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
  daily,
  friends,
  onStart,
  starting,
}: {
  daily: DailyStatus;
  friends: LeaderRow[];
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
        title={daily.in_progress ? "You're mid-run!" : "Today's letters are in"}
        sub={
          daily.players > 0
            ? `${daily.players} ${daily.players === 1 ? "player has" : "players have"} played today`
            : "Be the first to set a score today"
        }
      />

      <div className="glass !rounded-3xl p-5 space-y-3">
        <Rule n="1" text="One 60-second run. Same letters for everyone." />
        <Rule n="2" text="Letters you use are replaced by the next ones in line." />
        <Rule n="★" wild text="The star tile is a wildcard: any letter you need." />
        <Rule n="3" text="Chain words within 8 seconds for up to 3x." />
        {daily.streak > 0 &&
          (flags.wins_and_streaks ? (
            <StreakStatus daily={daily} />
          ) : (
            <p className="text-sm text-orange-300 font-bold pt-1">🔥 {daily.streak}-day streak. Keep it going!</p>
          ))}
      </div>

      {suggestPractice ? (
        <div className="space-y-3">
          <p className="text-center text-sm font-semibold text-white/70">First time? You only get one run a day, so warm up first.</p>
          <Link href="/practice" className="btn-zap w-full text-xl py-5">Try a practice round</Link>
          <button
            onClick={() => {
              markPracticed();
              onStart();
            }}
            disabled={starting}
            className="btn-ghost w-full"
          >
            {starting ? "Dealing…" : "Skip, start my run"}
          </button>
        </div>
      ) : (
        <button onClick={onStart} disabled={starting} className="btn-zap w-full text-xl py-5">
          {starting ? "Dealing…" : daily.in_progress ? "Back to my run" : "Start my run"}
        </button>
      )}

      {friends.length > 1 ? (
        <section className="space-y-2">
          <h2 className="label">
            Friends today {played.length > 0 && <span className="text-white/40">· {played.length} played</span>}
          </h2>
          <LeaderList rows={friends} pendingLabel="not played yet" pendingAction={nudge} />
        </section>
      ) : (
        <Link href="/friends" className="btn-ghost w-full">
          <FiUsers size={16} /> Add friends to compete
        </Link>
      )}
    </>
  );
}

function Rule({ n, text, wild }: { n: string; text: string; wild?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`w-7 h-7 flex-shrink-0 flex items-center justify-center text-sm font-black ${wild ? "rounded-lg bg-grape" : "rounded-full bg-white/10"}`}
      >{n}</span>
      <span className="text-white/80 font-semibold">{text}</span>
    </div>
  );
}

function Results({ daily, friends }: { daily: DailyStatus; friends: LeaderRow[] }) {
  const me = friends.find((f) => f.is_me);
  const playedFriends = friends.filter((f) => f.played_today);
  const beat = me ? playedFriends.filter((f) => !f.is_me && f.score < me.score).length : 0;
  const nudge = useNudge();
  const fancyStreaks = useFlags().wins_and_streaks;
  const tier = streakTier(daily.streak);

  const share = async () => {
    const origin = process.env.NEXT_PUBLIC_SHARE_ORIGIN || window.location.origin;
    const text = `I scored ${daily.score} on today's Zaggle${daily.best_word ? ` (best word: ${daily.best_word})` : ""}. Can you beat it?`;
    try {
      if (navigator.share) await navigator.share({ title: "Zaggle", text, url: origin });
      else await navigator.clipboard.writeText(`${text} ${origin}`);
    } catch {
      /* dismissed */
    }
  };

  return (
    <>
      <Header title="Today's run" sub={`Next letters in`} />
      <p className="text-center -mt-4 text-white/60 font-bold">
        <NextDrop />
      </p>

      <div className="glass !rounded-3xl p-6 text-center">
        <p className="text-6xl font-black tabular-nums text-zap">{daily.score ?? 0}</p>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/40 mt-1">points</p>
        <div className="grid grid-cols-3 gap-2 mt-5">
          <Stat value={daily.rank ? `#${daily.rank}` : "–"} label={`of ${daily.players}`} />
          <Stat value={daily.words.length} label="words" />
          <Stat
            value={
              daily.streak === 0 ? "–" : fancyStreaks ? <StreakFlame days={daily.streak} /> : `🔥${daily.streak}`
            }
            label="streak"
          />
        </div>
        {fancyStreaks && daily.best_streak > 1 && (
          <p className="text-sm text-white/50 mt-4">
            {tier.name && <span className="font-black text-orange-300">{tier.name}! </span>}
            {daily.streak >= daily.best_streak ? (
              "This is your best streak yet."
            ) : (
              <>
                Best streak <span className="font-black text-white">{daily.best_streak} days</span>
              </>
            )}
          </p>
        )}
        {daily.best_word && (
          <p className="text-sm text-white/50 mt-4">
            Best word <span className="font-black text-white tracking-wider">{daily.best_word.toUpperCase()}</span>
          </p>
        )}
      </div>

      <section className="space-y-2">
        <h2 className="label">You vs friends today</h2>
        {friends.length > 1 ? (
          <>
            {playedFriends.length > 1 && (
              <p className="text-sm text-white/60 -mt-1 mb-1">
                {beat === playedFriends.length - 1
                  ? "You're on top. For now."
                  : beat > 0
                  ? `You beat ${beat} ${beat === 1 ? "friend" : "friends"} so far.`
                  : "Your friends are ahead today. Get them tomorrow!"}
              </p>
            )}
            <LeaderList rows={friends} pendingLabel="not played yet" pendingAction={nudge} />
          </>
        ) : (
          <Link href="/friends" className="btn-grape w-full">
            <FiUsers size={16} /> Add friends to compare scores
          </Link>
        )}
      </section>

      <ReminderOptIn />

      <div className="grid grid-cols-2 gap-2">
        <Link href="/leaderboard" className="btn-ghost">
          <FiAward size={16} /> Leaderboards
        </Link>
        <button onClick={share} className="btn-ghost">
          <FiShare2 size={16} /> Share
        </button>
      </div>

      {daily.words.length > 0 && (
        <details className="text-sm">
          <summary className="text-white/40 font-semibold cursor-pointer">Your words</summary>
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
    <div className="rounded-2xl bg-white/[0.04] py-3">
      <p className="text-xl font-black tabular-nums">{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/40">{label}</p>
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
