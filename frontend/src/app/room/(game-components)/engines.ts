// What PlayerActionPanel talks to while a round is running. Live rooms
// (room-play) and the daily challenge (daily-play) are Edge Functions that own
// hands, scores and the clock; the practice round runs on the device.
import { dailyPlay, type DailyRun } from "@/lib/social";
import { finishRoom, roomPlay, roomState, type SeatResult } from "@/lib/rooms";
import { COMBO_WINDOW_MS, predictPlay, type Dictionary } from "@/lib/gameRules";
import type { Player } from "@/models/player";

export interface PlayResult {
  valid: boolean;
  message: string;
  player: Player;
  swapped?: boolean;
  combo: number;
  combo_window?: number;
  points?: number;
  multiplier?: number;
  difficulty_bonus?: number;
}

export interface ShuffleResult {
  player: Player;
  penalty_applied?: boolean;
  penalty_amount?: number;
}

export interface GameEngine {
  play(word: string, player: Player): Promise<PlayResult>;
  shuffle(player: Player): Promise<ShuffleResult>;
  /** The server's current state, after a request that may or may not have arrived. */
  sync(player: Player): Promise<Player>;
  timeUp(): void;
  /** Practice only: swap a tile for a wildcard, so the wildcard tip has one to point at. */
  dealWildcard?(): Player;
}

const TIMEOUT_MS = 8000;

/** A stuck request shouldn't freeze a 60-second round; the caller re-syncs. */
function withTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Connection is slow")), TIMEOUT_MS);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

type ServerState = Pick<
  SeatResult,
  "hand" | "next" | "score" | "words" | "combo" | "max_combo" | "message" | "valid" | "swapped" | "combo_window" | "points" | "multiplier" | "difficulty_bonus"
>;

const toPlayer = (player: Player, s: ServerState): Player => ({
  ...player,
  hand: s.hand,
  next: s.next,
  score: s.score,
  word_history: s.words.map((w) => w.word),
  words: s.words,
  combo: s.combo,
  max_combo: s.max_combo,
});

const toResult = (player: Player, s: ServerState): PlayResult => ({
  valid: !!s.valid,
  message: s.message ?? (s.valid ? "Valid word" : "Invalid word"),
  player: toPlayer(player, s),
  swapped: s.swapped,
  combo: s.combo,
  combo_window: s.combo_window,
  points: s.points,
  multiplier: s.multiplier,
  difficulty_bonus: s.difficulty_bonus,
});

/** Live room. Other players' scores arrive through the room's Realtime channel. */
export function roomEngine(code: string): GameEngine {
  return {
    async play(word, player) {
      const seat = await withTimeout(roomPlay({ action: "play", code, word }));
      if (!seat.hand) throw new Error(seat.error ?? "Couldn't play that");
      return toResult(player, seat);
    },
    async shuffle(player) {
      const seat = await withTimeout(roomPlay({ action: "shuffle", code }));
      if (!seat.hand) throw new Error(seat.error ?? "Couldn't shuffle");
      return { player: toPlayer(player, seat), penalty_applied: seat.penalty_applied, penalty_amount: seat.penalty_amount };
    },
    async sync(player) {
      const room = await withTimeout(roomState(code));
      const me = room?.players.find((p) => p.is_me);
      if (!room || !me) throw new Error("Room not found");
      return {
        ...player,
        hand: room.me.hand,
        next: room.me.next,
        score: me.score,
        word_history: me.words,
        // room_state has no points per word; keep the ones we know.
        words: me.words.map((word, i) => ({ word, points: player.words?.[i]?.points ?? 0 })),
        combo: room.me.combo,
        max_combo: me.max_combo,
      };
    },
    timeUp: () => {
      finishRoom(code).catch(() => {});
    },
  };
}

/** Daily challenge. Every response carries the whole run. */
export function dailyEngine(runId: string, onTimeUp: () => void): GameEngine {
  const checked = (run: DailyRun, problem: string) => {
    if (!run.run_id) throw new Error(run.error ?? problem);
    return run;
  };
  return {
    play: async (word, player) =>
      toResult(player, checked(await withTimeout(dailyPlay({ action: "play", run_id: runId, word })), "Couldn't play that")),
    async shuffle(player) {
      const run = checked(await withTimeout(dailyPlay({ action: "shuffle", run_id: runId })), "Couldn't shuffle");
      return { player: toPlayer(player, run), penalty_applied: run.penalty_applied, penalty_amount: run.penalty_amount };
    },
    // "start" returns today's run if there already is one.
    sync: async (player) => toPlayer(player, checked(await withTimeout(dailyPlay({ action: "start" })), "Couldn't reload")),
    timeUp: onTimeUp,
  };
}

/**
 * Practice round: no server, no clock, nothing saved. Like the server, it keeps
 * its own copy of the game: the player passed to play() has already moved on.
 */
export function practiceEngine(dict: Dictionary, first: Player, letters: string[]): GameEngine {
  let state = first;
  let lastPlay = 0;
  const topUp = (next: string[]) => (next.length < 14 ? [...next, ...letters] : next);
  return {
    async play(word) {
      const now = Date.now();
      const before = now - lastPlay <= COMBO_WINDOW_MS ? state.combo ?? 0 : 0;
      const p = predictPlay(dict, state.hand, state.next ?? letters, word, before);
      if (!p) {
        state = { ...state, combo: 0 };
        return { valid: false, message: "Invalid word", player: state, combo: 0 };
      }
      lastPlay = now;
      const words = [...(state.words ?? []), p.word];
      state = {
        ...state,
        hand: p.hand,
        next: topUp(p.next),
        score: state.score + p.word.points,
        words,
        word_history: words.map((w) => w.word),
        combo: p.combo,
      };
      return {
        valid: true,
        message: "Valid word",
        swapped: p.swapped,
        combo: p.combo,
        points: p.word.points,
        multiplier: p.multiplier,
        difficulty_bonus: p.bonus,
        player: state,
      };
    },
    async shuffle() {
      const next = topUp(state.next ?? []);
      state = { ...state, hand: [...state.hand.slice(3), ...next.slice(0, 3)], next: topUp(next.slice(3)) };
      return { player: state };
    },
    sync: async () => state,
    timeUp: () => {},
    dealWildcard() {
      if (!state.hand.includes("_")) state = { ...state, hand: [...state.hand.slice(0, -1), "_"] };
      return state;
    },
  };
}
