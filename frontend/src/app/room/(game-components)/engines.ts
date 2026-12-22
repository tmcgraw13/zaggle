// What PlayerActionPanel talks to while a round is running. Live rooms use
// the game server + Socket.IO; the daily challenge uses the daily-play Edge
// Function, which is authoritative for hands, scores and the clock.
import { playWord, getWordCount, shuffleHand } from "@/services/apiService";
import socket from "@/utils/socket";
import { dailyPlay, type DailyRun } from "@/lib/social";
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
  /** After any score change (live rooms tell the other players). */
  changed?(): void;
}

export function roomEngine(gameCode: string): GameEngine {
  return {
    play: (word, player, bonus) => playWord(word, player, gameCode, bonus),
    shuffle: (player, withPenalty) => shuffleHand(gameCode, player.username, withPenalty),
    wordCount: (hand) => getWordCount(hand),
    timeUp: () => socket.emit("end_game", gameCode),
    changed: () => socket.emit("score_update", { gameCode }),
  };
}

/**
 * Daily challenge. Every response carries the run's new hand and the number
 * of words it allows, so word counts never need the game server.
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
