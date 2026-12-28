import type { DiamondWins } from "@/lib/social";
import CountPill from "./CountPill";

/** A player's diamonds beside their name; nothing until they have one. */
export default function Diamonds({ count = 0 }: { count?: number }) {
  if (count === 0) return null;
  return <CountPill icon="💎" count={count} label={count === 1 ? "diamond" : "diamonds"} className="bg-sky-400/15 text-sky-200" />;
}

const times = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** The player's own total and which wins it came from; nothing until they have one. */
export function MyDiamonds({ wins: { diamonds, daily, weekly } }: { wins: DiamondWins }) {
  if (diamonds === 0) return null;
  return (
    <section
      aria-label="Your diamonds"
      className="ny-solid flex items-center gap-3.5 rounded-3xl border border-sky-300/30 bg-ink-700/90 bg-gradient-to-r from-sky-400/20 to-violet-500/10 px-4 py-3"
    >
      <span className="text-3xl leading-none" aria-hidden>💎</span>
      <div className="min-w-0 flex-1">
        <p className="font-black leading-tight">{times(diamonds, "diamond")}</p>
        <p className="text-xs text-white/75">
          {times(daily, "daily win")} · {times(weekly, "weekly win")} against everyone
        </p>
      </div>
      <dl className="flex-shrink-0 space-y-0.5 text-right text-xs">
        <div><dt className="inline text-white/70">Day </dt><dd className="inline font-black text-sky-200">+1</dd></div>
        <div><dt className="inline text-white/70">Week </dt><dd className="inline font-black text-sky-200">+3</dd></div>
      </dl>
    </section>
  );
}
