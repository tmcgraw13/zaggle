import PlayerIcon from "@/app/room/(game-components)/PlayerIcon";
import type { Winner } from "@/lib/social";
import Diamonds from "./Diamonds";
import Medal from "./Medal";

/** How each place stands on the podium: step height and colour, and the ring around the player. */
const STEPS = {
  1: { step: "min-h-16 pb-8 from-amber-300/40 to-amber-300/5 border-amber-300/60", icon: "h-14 w-14 ring-amber-300", score: "text-amber-200" },
  2: { step: "min-h-11 pb-4 from-slate-200/30 to-slate-200/5 border-slate-200/50", icon: "h-11 w-11 ring-slate-300", score: "text-slate-100" },
  3: { step: "min-h-8 pb-1 from-orange-500/35 to-orange-500/5 border-orange-400/50", icon: "h-11 w-11 ring-orange-400", score: "text-orange-200" },
};

/** The winners of a finished day or week, with the diamonds each one won. */
export default function Podium({ title, winners, period, showDiamonds = false }: {
  title: string;
  winners: Winner[];
  period: "yesterday" | "last week";
  showDiamonds?: boolean;
}) {
  if (winners.length === 0) return null;
  return (
    <section className="glass overflow-hidden px-4 pt-4">
      <h2 className="label text-center !mb-3">{title}</h2>
      <ol className="flex items-end justify-center gap-2">
        {winners.map((w) => <Step key={w.user_id} winner={w} period={period} showDiamonds={showDiamonds} />)}
      </ol>
    </section>
  );
}

/** Read out first to third, but shown with the winner in the middle. */
function Step({ winner: r, period, showDiamonds }: { winner: Winner; period: "yesterday" | "last week"; showDiamonds: boolean }) {
  const look = STEPS[r.place];
  const order = { 1: "order-2", 2: "order-1", 3: "order-3" }[r.place];
  return (
    <li className={`flex min-w-0 max-w-28 flex-1 flex-col items-center ${order}`}>
      <span className="relative">
        <span className={`block overflow-hidden rounded-full bg-ink-700 p-1 ring-2 ${look.icon}`}>
          <PlayerIcon icon={r.icon} />
        </span>
        <Medal place={r.place} period={period} className={`absolute -bottom-1.5 -right-2 ${r.place === 1 ? "text-2xl" : "text-xl"}`} />
      </span>
      <span className={`mt-2 w-full truncate text-center text-sm font-bold ${r.is_me ? "text-zap" : ""}`}>
        {r.is_me ? "You" : r.display_name}
      </span>
      <span className={`mt-1 flex w-full flex-col items-center gap-1.5 rounded-t-xl border-t-2 bg-gradient-to-b pt-1.5 ${look.step}`}>
        <span className={`whitespace-nowrap text-sm font-black tabular-nums leading-none ${look.score}`}>
          {r.score.toLocaleString()} <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">pts</span>
        </span>
        {showDiamonds && <Diamonds count={r.diamonds} won />}
      </span>
    </li>
  );
}
