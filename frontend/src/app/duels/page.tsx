"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiChevronDown, FiRefreshCw } from "react-icons/fi";
import CreateGame from "@/app/CreateGame";
import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import SignIn from "@/components/auth/SignIn";
import { useAuth } from "@/components/auth/AuthProvider";
import BadgeButtons from "@/components/social/BadgeButtons";
import { AddFriendButton, ReportButton } from "@/components/social/PlayerQuickActions";
import PlayerActions, { type PlayerRef } from "@/components/social/PlayerActions";
import { duelStats, type DuelResult, type DuelStats, type DuelTotals, type RecentDuel, type Rival } from "@/lib/duels";
import { useFlags } from "@/lib/flags";

const RESULTS: Record<DuelResult, { letter: string; word: string; chip: string; bar: string }> = {
  win: { letter: "W", word: "Won", chip: "bg-zap text-ink", bar: "bg-zap" },
  tie: { letter: "T", word: "Tied", chip: "bg-white/20 text-white", bar: "bg-white/30" },
  loss: { letter: "L", word: "Lost", chip: "bg-rose-500/25 text-rose-200", bar: "bg-rose-500" },
};

export default function DuelsPage() {
  const { status } = useAuth();
  const flags = useFlags();
  const [stats, setStats] = useState<DuelStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reportTarget, setReportTarget] = useState<PlayerRef | null>(null);
  const enabled = status === "ready" && flags.duel_stats;

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(false);
    try {
      setStats(await duelStats());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    load();
  }, [load]);

  if (status === "loading" || (status === "ready" && !flags.loaded)) return <Spinner />;
  if (status !== "ready") {
    return (
      <div className="max-w-sm mx-auto px-5 py-10">
        <SignIn subtitle="Sign in to see your duel stats." />
      </div>
    );
  }
  if (!flags.duel_stats) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center gap-4">
        <h1 className="text-2xl font-black">Duel stats are taking a break</h1>
        <Link href="/" className="btn-zap px-6">Back home</Link>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 pb-16 pt-2 space-y-8">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Duel stats</h1>
          <p className="text-white/50 text-sm">How you do when you challenge friends live.</p>
        </div>
        <button onClick={load} disabled={loading} className="icon-btn flex-shrink-0" aria-label="Refresh">
          <FiRefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </header>

      {error && <p className="text-rose-400 text-sm" role="alert">Couldn&apos;t load your stats. Try again.</p>}
      {!stats ? (
        !error && <Spinner />
      ) : stats.totals.played === 0 ? (
        <section className="glass !rounded-3xl p-6 text-center">
          <p className="text-4xl" aria-hidden>⚔️</p>
          <h2 className="mt-3 text-lg font-black">No duels yet</h2>
          <p className="mt-1 text-sm text-white/55">
            Create a room and send a friend the code. Your record against them shows up here after the first round.
          </p>
        </section>
      ) : (
        <>
          <Totals totals={stats.totals} />
          {stats.rivals.length > 0 && (
            <section className="space-y-2">
              <h2 className="label">Head to head</h2>
              {stats.rivals.map((r) => (
                <RivalRow key={r.user_id} rival={r} onReport={() => setReportTarget(r)} />
              ))}
            </section>
          )}
          <section className="space-y-2">
            <h2 className="label">Recent duels</h2>
            {stats.recent.map((d) => <RecentRow key={d.id} duel={d} />)}
          </section>
        </>
      )}

      {flags.live_games && stats && <CreateGame label="Challenge a friend" />}
      {reportTarget && <PlayerActions player={reportTarget} onClose={() => setReportTarget(null)} onChanged={load} />}
    </div>
  );
}

function Spinner() {
  return <div className="mx-auto my-10 w-8 h-8 rounded-full border-4 border-white/10 border-t-zap animate-spin" />;
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function recordText({ wins, losses, ties }: { wins: number; losses: number; ties: number }) {
  return `${wins} won · ${losses} lost${ties ? ` · ${ties} tied` : ""}`;
}

/** Wins, ties and losses as shares of one bar. The numbers are always written next to it. */
function RecordBar({ wins, losses, ties }: { wins: number; losses: number; ties: number }) {
  const parts = ([["win", wins], ["tie", ties], ["loss", losses]] as const).filter(([, n]) => n > 0);
  return (
    <div className="flex h-2 gap-0.5" aria-hidden>
      {parts.map(([result, n]) => (
        <span key={result} className={`rounded-[4px] min-w-[4px] ${RESULTS[result].bar}`} style={{ flexGrow: n, flexBasis: 0 }} />
      ))}
    </div>
  );
}

function Totals({ totals: t }: { totals: DuelTotals }) {
  return (
    <section className="space-y-2" aria-label="Your totals">
      <div className="glass !rounded-3xl p-5 space-y-3">
        <div className="flex items-end justify-between">
          <p>
            <span className="text-5xl font-black leading-none">{Math.round((t.wins / t.played) * 100)}%</span>
            <span className="ml-2 text-sm font-bold text-white/55">win rate</span>
          </p>
          <p className="text-sm font-bold text-white/55">{count(t.played, "duel", "duels")}</p>
        </div>
        <RecordBar {...t} />
        <p className="text-sm font-semibold text-white/70">{recordText(t)}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Tile value={t.win_streak} label="Win streak" note={`Best ${t.best_win_streak}`} />
        <Tile value={t.best_score} label="Best score" note={`Average ${t.avg_score}`} />
        <Tile value={`${t.best_combo}x`} label="Best combo" />
      </div>
      {t.best_word && (
        <p className="ny-solid rounded-2xl border border-white/[0.06] bg-white/[0.04] px-4 py-3 text-sm text-white/55">
          Best word <b className="ml-1 font-black tracking-wider text-white">{t.best_word}</b>
          <span className="float-right font-bold tabular-nums">{t.best_word_points} pts</span>
        </p>
      )}
    </section>
  );
}

function Tile({ value, label, note }: { value: React.ReactNode; label: string; note?: string }) {
  return (
    <div className="ny-solid rounded-2xl border border-white/[0.06] bg-white/[0.04] p-3 text-center">
      <p className="text-2xl font-black">{value}</p>
      <p className="text-xs font-bold text-white/60">{label}</p>
      {note && <p className="text-xs text-white/40">{note}</p>}
    </div>
  );
}

function RivalRow({ rival: r, onReport }: { rival: Rival; onReport: () => void }) {
  const [addError, setAddError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const lead = r.wins - r.losses;
  return (
    <div className="ny-solid rounded-2xl border border-white/[0.06] bg-white/[0.04] px-3 py-3 space-y-2.5">
      <div className="flex items-center gap-3">
        <span className="w-9 h-9 flex-shrink-0"><PlayerIcon icon={r.icon} /></span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold truncate">{r.display_name}</span>
          <span className="block text-xs text-white/50 truncate">
            {lead > 0 ? `You lead by ${lead}` : lead < 0 ? `They lead by ${-lead}` : "All square"}
          </span>
        </span>
        <BadgeButtons badges={r.badges} name={r.display_name} />
        <span className="text-xl font-black tabular-nums" aria-label={recordText(r)}>{r.wins}–{r.losses}</span>
        <button
          className="p-2 -mr-2 text-white/40 hover:text-white/70"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={`Details against ${r.display_name}`}
        >
          <FiChevronDown size={18} className={`transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      <RecordBar {...r} />
      {open && (
        <div className="space-y-3 pt-1">
          <p className="text-sm font-semibold text-white/70">{recordText(r)}</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-white/50">
                <td />
                <th scope="col" className="w-16 pb-1 text-right font-bold">You</th>
                <th scope="col" className="w-24 max-w-24 truncate pb-1 pl-3 text-right font-bold">{r.display_name}</th>
              </tr>
            </thead>
            <tbody className="font-bold tabular-nums">
              <Compare label="Average score" mine={r.my_avg} theirs={r.their_avg} />
              <Compare label="Best score" mine={r.my_best} theirs={r.their_best} />
            </tbody>
          </table>
          <div className="flex items-center justify-between">
            <span className="text-xs text-white/50">{r.form.length > 1 ? `Last ${r.form.length}, newest on the right` : "Last duel"}</span>
            <span className="flex gap-1">{r.form.map((f, i) => <ResultChip key={i} result={f} />)}</span>
          </div>
          <div className="flex justify-between">
            <ReportButton player={r} onClick={onReport} />
            <AddFriendButton player={r} onError={setAddError} />
          </div>
          {addError && <p className="text-right text-sm text-rose-400" role="alert">{addError}</p>}
        </div>
      )}
    </div>
  );
}

function Compare({ label, mine, theirs }: { label: string; mine: number; theirs: number }) {
  return (
    <tr>
      <th scope="row" className="py-0.5 text-left font-semibold text-white/60">{label}</th>
      <td className={`text-right ${mine > theirs ? "text-white" : "text-white/60"}`}>{mine}</td>
      <td className={`text-right ${theirs > mine ? "text-white" : "text-white/60"}`}>{theirs}</td>
    </tr>
  );
}

function ResultChip({ result }: { result: DuelResult }) {
  const r = RESULTS[result];
  return (
    <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg text-xs font-black ${r.chip}`} role="img" aria-label={r.word} title={r.word}>
      {r.letter}
    </span>
  );
}

function RecentRow({ duel: d }: { duel: RecentDuel }) {
  const [top] = d.opponents;
  const others = d.players - 2;
  const when = new Date(d.started_at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <div className="ny-solid flex items-center gap-3 rounded-2xl border border-white/[0.05] bg-white/[0.03] px-3 py-2.5">
      <ResultChip result={d.result} />
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-sm truncate">
          vs {top?.display_name ?? "a hidden player"}
          {others > 0 && ` + ${others} more`}
        </span>
        <span className="block text-xs text-white/45">
          {when}
          {d.players > 2 && ` · ${d.place} of ${d.players}`}
        </span>
      </span>
      <span className="font-black tabular-nums">
        {d.score}
        {top && <span className="text-white/45"> – {top.score}</span>}
      </span>
    </div>
  );
}
