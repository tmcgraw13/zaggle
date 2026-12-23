// Streak tiers and the "your streak is about to end" rule. How each tier looks
// is in components/social/StreakFlame.tsx.
import type { DailyStatus } from "./social";

export interface StreakTier {
  /** Days needed to reach it. */
  days: number;
  name: string | null;
}

const TIERS: StreakTier[] = [
  { days: 1, name: null },
  { days: 3, name: "Warming up" },
  { days: 7, name: "On fire" },
  { days: 14, name: "Blazing" },
  { days: 30, name: "Inferno" },
  { days: 50, name: "Legendary" },
  { days: 100, name: "Unstoppable" },
];

export const streakTier = (days: number): StreakTier => TIERS.filter((t) => days >= t.days).pop() ?? TIERS[0];

/** The next tier to reach, or null at the top. */
export const nextTier = (days: number): StreakTier | null => TIERS.find((t) => t.days > days) ?? null;

/** A streak worth saving, and today's challenge is there but not played yet. */
export const isAtRisk = (daily: DailyStatus): boolean => daily.available && !daily.played && daily.streak >= 2;

/** Less than this before the drop, the warning turns red. */
export const URGENT_MS = 3 * 3_600_000;
