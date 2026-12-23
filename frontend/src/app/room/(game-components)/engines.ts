// What PlayerActionPanel talks to while a round is running. Both modes are
// server-authoritative Edge Functions that own hands, scores and the clock:
// live rooms use room-play, the daily challenge uses daily-play.
import { dailyPlay, type DailyRun } from "@/lib/social";
import { finishRoom, roomPlay, type SeatResult } from "@/lib/rooms";
import type { Player } from "@/models/player";

export interface PlayResult {
  message: string;
  player: Player;
  combo?: number;
  combo_window?: number;
  base_points?: number;
  points?: number;
  multiplier?: number;
  difficulty_bonus?: number;
}

export interface ShuffleResult {
  player?: Player;
  penalty_applied?: boolean;
  penalty_amount?: number;
}

export interface GameEngine {
  play(word: string, player: Player, difficultyBonus: number): Promise<PlayResult>;
  shuffle(player: Player, withPenalty: boolean): Promise<ShuffleResult>;
  wordCount(hand: string[]): Promise<{ count: number }>;
  timeUp(): void;
}

/**
 * Live room. Like the daily challenge, every response carries the new hand and
 * how many words it allows. Other players' scores arrive through the room's
 * Realtime channel, so nothing needs announcing here.
 */
export function roomEngine(code: string): GameEngine {
  const counts = new Map<string, number>();

  const toPlayer = (player: Player, seat: SeatResult): Player => ({
    ...player,
    hand: seat.hand,
    score: seat.score,
    word_history: seat.words.map((w) => w.word),
    combo: seat.combo,
    max_combo: seat.max_combo,
  });

  const remember = (seat: SeatResult) => {
    if (seat.hand) counts.set(seat.hand.join(""), seat.word_count);
  };

  return {
    async play(word, player) {
      const seat = await roomPlay({ action: "play", code, word });
      if (!seat.hand) throw new Error(seat.error ?? seat.message ?? "Couldn't play that");
      remember(seat);
      return {
        message: seat.message ?? (seat.valid ? "Valid word" : "Invalid word"),
        player: toPlayer(player, seat),
        combo: seat.combo,
        combo_window: seat.combo_window,
        base_points: seat.base_points,
        points: seat.points,
        multiplier: seat.multiplier,
        difficulty_bonus: seat.difficulty_bonus,
      };
    },
    async shuffle(player) {
      const seat = await roomPlay({ action: "shuffle", code });
      if (!seat.hand) throw new Error(seat.error ?? "Couldn't shuffle");
      remember(seat);
      return { player: toPlayer(player, seat), penalty_applied: seat.penalty_applied, penalty_amount: seat.penalty_amount };
    },
    wordCount: async (hand) => ({ count: counts.get(hand.join("")) ?? 16 }),
    timeUp: () => {
      finishRoom(code).catch(() => {});
    },
  };
}

/**
 * Daily challenge. Every response carries the run's new hand and the number
 * of words it allows, so the app never has to count them itself.
 */
export function dailyEngine(runId: string, first: DailyRun, onUpdate: (run: DailyRun) => void, onTimeUp: () => void): GameEngine {
  const counts = new Map<string, number>([[first.hand.join(""), first.word_count]]);

  const toPlayer = (player: Player, run: DailyRun): Player => ({
    ...player,
    hand: run.hand,
    score: run.score,
    word_history: run.words.map((w) => w.word),
    combo: run.combo,
    max_combo: run.max_combo,
  });

  const remember = (run: DailyRun) => {
    if (run.hand) counts.set(run.hand.join(""), run.word_count);
    onUpdate(run);
  };

  return {
    async play(word, player) {
      const run = await dailyPlay({ action: "play", run_id: runId, word });
      if (!run.run_id) throw new Error(run.error ?? "Couldn't play that");
      remember(run);
      return {
        message: run.message ?? (run.valid ? "Valid word" : "Invalid word"),
        player: toPlayer(player, run),
        combo: run.combo,
        combo_window: run.combo_window,
        base_points: run.base_points,
        points: run.points,
        multiplier: run.multiplier,
        difficulty_bonus: run.difficulty_bonus,
      };
    },
    async shuffle(player) {
      const run = await dailyPlay({ action: "shuffle", run_id: runId });
      if (!run.run_id) throw new Error(run.error ?? "Couldn't shuffle");
      remember(run);
      return { player: toPlayer(player, run), penalty_applied: run.penalty_applied, penalty_amount: run.penalty_amount };
    },
    // 16 = "plenty": no tough-hand bonus shown until the server says otherwise.
    wordCount: async (hand) => ({ count: counts.get(hand.join("")) ?? 16 }),
    timeUp: onTimeUp,
  };
}
