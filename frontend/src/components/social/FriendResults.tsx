import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import type { FriendResult, FriendResults as Results } from "@/lib/social";
import Medal from "./Medal";

/** How each place stands on the podium: step height and colour, and the ring around the player. */
const STEPS = {
  1: { step: "h-16 from-amber-300/40 to-amber-300/5 border-amber-300/60", icon: "h-14 w-14 ring-amber-300", score: "text-amber-200" },
  2: { step: "h-11 from-slate-200/30 to-slate-200/5 border-slate-200/50", icon: "h-11 w-11 ring-slate-300", score: "text-slate-100" },
  3: { step: "h-8 from-orange-500/35 to-orange-500/5 border-orange-400/50", icon: "h-11 w-11 ring-orange-400", score: "text-orange-200" },
};

/** Who won last week and yesterday, among the player and their friends. */
export default function FriendResults({ results: { week, yesterday } }: { results: Results }) {
  if (week.length === 0 && !yesterday) return null;
  return (
    <section className="glass overflow-hidden" aria-label="Daily challenge results">
      {week.length > 0 && (
        <div className="px-4 pt-4">
          <h2 className="label text-center !mb-3">Last week&apos;s winners</h2>
          <ol className="flex items-end justify-center gap-2">
            {week.map((r) => <Step key={r.user_id} result={r} />)}
          </ol>
        </div>
      )}
      {yesterday && (
        <div className={`flex items-center gap-2.5 px-4 py-3 ${week.length > 0 ? "border-t border-white/10" : ""}`}>
          <span className="text-xl leading-none" aria-hidden>👑</span>
          <span className="h-8 w-8 flex-shrink-0"><PlayerIcon icon={yesterday.icon} /></span>
          <p className="min-w-0 flex-1 truncate text-sm">
            <b>{yesterday.is_me ? "You" : yesterday.display_name}</b> <span className="text-white/70">won yesterday</span>
          </p>
          <Points value={yesterday.score} className="text-base" />
        </div>
      )}
    </section>
  );
}

/** Read out first to third, but shown with the winner in the middle. */
function Step({ result: r }: { result: FriendResult }) {
  const look = STEPS[r.place];
  const order = { 1: "order-2", 2: "order-1", 3: "order-3" }[r.place];
  return (
    <li className={`flex min-w-0 max-w-28 flex-1 flex-col items-center ${order}`}>
      <span className="relative">
        <span className={`block overflow-hidden rounded-full bg-ink-700 p-1 ring-2 ${look.icon}`}>
          <PlayerIcon icon={r.icon} />
        </span>
        <Medal place={r.place} className={`absolute -bottom-1.5 -right-2 ${r.place === 1 ? "text-2xl" : "text-xl"}`} />
      </span>
      <span className={`mt-2 w-full truncate text-center text-sm font-bold ${r.is_me ? "text-zap" : ""}`}>
        {r.is_me ? "You" : r.display_name}
      </span>
      <span className={`mt-1 flex w-full items-start justify-center rounded-t-xl border-t-2 bg-gradient-to-b pt-1.5 ${look.step}`}>
        <Points value={r.score} className={`text-sm ${look.score}`} />
      </span>
    </li>
  );
}

function Points({ value, className }: { value: number; className: string }) {
  return (
    <span className={`whitespace-nowrap font-black tabular-nums leading-none ${className}`}>
      {value.toLocaleString()} <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">pts</span>
    </span>
  );
}
