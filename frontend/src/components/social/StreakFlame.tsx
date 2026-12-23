import { streakTier } from "@/lib/streaks";

/** Looks by the days a tier starts at: pill colours, and a CSS filter that recolours the flame emoji. */
const LOOKS: Record<number, { pill: string; flame?: string; flicker?: boolean }> = {
  1: { pill: "text-orange-300" },
  3: { pill: "text-orange-300 bg-orange-400/10" },
  7: { pill: "text-orange-200 bg-orange-500/25", flicker: true },
  14: { pill: "text-red-200 bg-red-500/25", flame: "hue-rotate(-20deg) saturate(1.4)", flicker: true },
  30: { pill: "text-pink-200 bg-pink-500/25", flame: "hue-rotate(-60deg) saturate(1.3)", flicker: true },
  50: { pill: "text-violet-200 bg-violet-500/30", flame: "hue-rotate(-120deg) saturate(1.3)", flicker: true },
  100: { pill: "text-sky-100 bg-gradient-to-r from-sky-500/40 to-violet-500/40", flame: "hue-rotate(170deg) saturate(1.4)", flicker: true },
};

/** A streak's flame, which changes colour and name as the streak grows. */
export default function StreakFlame({
  days,
  showName = false,
  best,
}: {
  days: number;
  showName?: boolean;
  /** Adds "best 21" when their record is longer than this streak. */
  best?: number;
}) {
  const tier = streakTier(days);
  const look = LOOKS[tier.days];
  const showBest = best !== undefined && best > days;
  return (
    <span
      role="img"
      aria-label={`${days}-day streak${tier.name ? `, ${tier.name}` : ""}${showBest ? `, best ${best}` : ""}`}
      className={`inline-flex items-center gap-1 rounded-full text-xs font-black whitespace-nowrap ${
        tier.name ? "px-2 py-0.5" : ""
      } ${look.pill}`}
    >
      <span style={{ filter: look.flame }}>
        <span className={`inline-block ${look.flicker ? "animate-flicker" : ""}`}>🔥</span>
      </span>
      <span className="tabular-nums">{days}</span>
      {showName && tier.name && <span className="font-bold">{tier.name}</span>}
      {showBest && <span className="font-semibold opacity-60">· best {best}</span>}
    </span>
  );
}
