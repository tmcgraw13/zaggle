// Game rules shared by the daily challenge (daily-play) and live rooms
// (room-play): scoring, the dictionary, and dealing tiles from a letter
// sequence. Every word is checked here on the server, never trusted from the app.
//
// Scoring: letter values + length bonus, a combo multiplier for words played
// within 8s of each other (x1 → x3), a bonus when the hand allows few words,
// and a 5-point shuffle cost unless the hand allows 15 words or fewer.
// The word list is built by dictionary/build_dictionary.py.
import WORD_LIST from "./words.json" with { type: "json" };

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ------------------------------------------------------------ rules
export const RUN_SECONDS = 60;
export const ROOM_COUNTDOWN_MS = 4000; // "Get ready, 3, 2, 1" before a room's round
export const GRACE_MS = 2500; // network slack for a word sent in the last second
export const HAND_SIZE = 7;
export const COMBO_WINDOW_S = 8;
export const COMBO_SLACK_MS = 750; // so a combo the app showed isn't lost to a slow connection
export const SHUFFLE_PENALTY = 5;
export const FREE_SHUFFLE_MAX_WORDS = 15;

export const LETTER_VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10, _: 0,
};
export const LENGTH_BONUS: Record<number, number> = { 3: 0, 4: 1, 5: 3, 6: 6, 7: 10 };

export function wordPoints(word: string): number {
  return [...word].reduce((s, c) => s + (LETTER_VALUES[c] ?? 0), 0) + (LENGTH_BONUS[word.length] ?? 0);
}

/** Who the caller says they are, for looking rows up while auth.getUser() checks it. Never trust it alone. */
export function claimedUserId(authHeader: string): string | null {
  try {
    const part = authHeader.replace(/^Bearer /i, "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const sub = JSON.parse(atob(part)).sub;
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
}

export function comboMultiplier(combo: number): number {
  return Math.min(1 + 0.5 * Math.max(combo - 1, 0), 3);
}

export function difficultyBonus(count: number): number {
  if (count === 1) return 15;
  if (count <= 3) return 10;
  if (count <= 5) return 7;
  if (count <= 9) return 4;
  if (count <= 15) return 2;
  return 0;
}

// ------------------------------------------------------------ dictionary
export const WORDS: string[] = (WORD_LIST as string[])
  .map((w) => w.toUpperCase())
  .filter((w) => /^[A-Z]{3,7}$/.test(w));
export const DICT = new Set(WORDS);
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Letter counts for every word, 26 bytes each: scanning the whole list this
// way takes a millisecond or two, against ~60 with a Map per word.
const WORD_COUNTS = new Uint8Array(WORDS.length * 26);
WORDS.forEach((w, i) => {
  for (let k = 0; k < w.length; k++) WORD_COUNTS[i * 26 + w.charCodeAt(k) - 65]++;
});

function handCounts(hand: Iterable<string>): { have: Uint8Array; blanks: number } {
  const have = new Uint8Array(26);
  let blanks = 0;
  for (const c of hand) {
    if (c === "_") blanks++;
    else have[c.charCodeAt(0) - 65]++;
  }
  return { have, blanks };
}

/** Calls `visit` with the index of every dictionary word the hand can make. */
function eachWord(hand: string[], visit: (index: number) => void): void {
  const { have, blanks } = handCounts(hand);
  for (let i = 0; i < WORDS.length; i++) {
    let left = blanks;
    for (let c = 0; c < 26 && left >= 0; c++) {
      const short = WORD_COUNTS[i * 26 + c] - have[c];
      if (short > 0) left -= short;
    }
    if (left >= 0) visit(i);
  }
}

/** Number of dictionary words the hand can make (same rule as the game's word count). */
export function countWords(hand: string[]): number {
  let n = 0;
  eachWord(hand, () => n++);
  return n;
}

/**
 * The tiles that spell `word` from `hand`: the word itself, with "_" wherever a
 * wildcard has to stand in. Null if the hand can't make it. A word may name the
 * wildcard ("C_T") or the letter it stands for ("CAT"); either way that tile is
 * a wildcard and scores 0.
 */
export function tilesFor(hand: string[], word: string): string | null {
  const left = [...hand];
  let tiles = "";
  for (const c of word) {
    let i = left.indexOf(c);
    if (i < 0) i = left.indexOf("_");
    if (i < 0) return null;
    tiles += left.splice(i, 1)[0];
  }
  return tiles;
}

/** The dictionary word that `word` spells, with wildcards filled in. Null if there isn't one. */
export function resolveWord(word: string): string | null {
  const at = word.indexOf("_");
  if (at < 0) return DICT.has(word) ? word : null;
  for (const l of ALPHABET) {
    const found = resolveWord(word.slice(0, at) + l + word.slice(at + 1));
    if (found) return found;
  }
  return null;
}

/** How a played word is stored: wildcard letters in lowercase ("CaT"), so the app can mark them and count them as 0. */
export function showWord(tiles: string, spelled: string): string {
  return [...spelled].map((c, i) => (tiles[i] === "_" ? c.toLowerCase() : c)).join("");
}

/** Remove `tiles` (from tilesFor) from `hand`. */
export function removeTiles(hand: string[], tiles: string): string[] {
  const left = [...hand];
  for (const c of tiles) {
    const i = left.indexOf(c);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
}

// ------------------------------------------------------------ dealing
// Same tile counts as the daily-challenge function (Scrabble bag).
export const BAG_COUNTS: Record<string, number> = {
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2,
  N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, _: 2,
};
export const BAG = Object.entries(BAG_COUNTS).flatMap(([l, n]) => Array(n).fill(l) as string[]);

export function randomIndex(n: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % n;
}

/** Next letter of the day's sequence; past the end, draw from the bag. */
export function draw(seq: string, index: number): string {
  return index < seq.length ? seq[index] : BAG[randomIndex(BAG.length)];
}

/**
 * Fill to 7 from the sequence; if no word is possible, swap tiles (free) until
 * one is. `swapped` tells the app to say so. The app predicts this step to feel
 * instant (frontend/src/lib/gameRules.ts), so change both together.
 */
export function refill(hand: string[], seq: string, index: number): { hand: string[]; index: number; swapped: boolean } {
  const h = [...hand];
  let i = index;
  let swapped = false;
  while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  for (let attempt = 0; attempt < 6 && countWords(h) === 0; attempt++) {
    swapped = true;
    h.splice(0, 3);
    while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  }
  return { hand: h, index: i, swapped };
}

/**
 * Letters sent ahead of time so the app can deal the next tiles without
 * waiting for the server. Three full hands at most: nobody gets the whole sequence.
 */
const LOOKAHEAD = HAND_SIZE * 3;
export function upcoming(seq: string, index: number): string[] {
  return [...seq.slice(index, index + LOOKAHEAD)];
}

// ------------------------------------------------------------ fresh sequences
/** A random letter sequence, drawn from the bag without replacement (refilled when empty). */
export function randomSequence(length: number): string {
  let s = "";
  let bag: string[] = [];
  while (s.length < length) {
    if (bag.length === 0) bag = [...BAG];
    s += bag.splice(randomIndex(bag.length), 1)[0];
  }
  return s;
}

export interface SequenceStats {
  /** Words the opening hand can make. */
  opening: number;
  /** Median words per hand over a simulated run. */
  typical: number;
  /** Hands with 5 words or fewer. */
  tight: number;
  /** Hands that had to be swapped because nothing could be made. */
  dead: number;
}

const SIMULATED_WORDS = 12;

/** Plays the sequence the way a person might (good words of up to 5 letters) and reports how it went. */
export function simulate(seq: string): SequenceStats {
  let dealt = { hand: [...seq.slice(0, HAND_SIZE)], index: HAND_SIZE, swapped: false };
  const counts: number[] = [];
  let dead = 0;
  for (let turn = 0; turn < SIMULATED_WORDS; turn++) {
    let n = 0;
    let best = "";
    let bestPoints = -1;
    eachWord(dealt.hand, (i) => {
      n++;
      const w = WORDS[i];
      if (w.length > 5) return;
      const p = wordPoints(w);
      if (p > bestPoints) [best, bestPoints] = [w, p];
    });
    counts.push(n);
    if (dealt.swapped || n === 0) dead++;
    const tiles = best ? tilesFor(dealt.hand, best)! : dealt.hand.slice(0, 3).join("");
    dealt = refill(removeTiles(dealt.hand, tiles), seq, dealt.index);
  }
  const sorted = [...counts].sort((a, b) => a - b);
  return {
    opening: counts[0],
    typical: sorted[Math.floor(sorted.length / 2)],
    tight: counts.filter((c) => c <= 5).length,
    dead,
  };
}

/** Fun enough to play: an easy start, plenty of words most of the time, never stuck. */
export function isFun(s: SequenceStats): boolean {
  return s.opening >= 40 && s.typical >= 45 && s.tight <= 1 && s.dead === 0;
}

/**
 * A brand-new sequence that plays well. Gives up after `tries` and returns the
 * best one so far, to stay well inside the Edge Function's CPU limit.
 */
export function funSequence(length: number, tries = 8): { letters: string; stats: SequenceStats } {
  let best: { letters: string; stats: SequenceStats } | null = null;
  const rate = (s: SequenceStats) => Math.min(s.opening, s.typical) - 40 * s.tight - 200 * s.dead;
  for (let i = 0; i < tries; i++) {
    const letters = randomSequence(length);
    const stats = simulate(letters);
    if (isFun(stats)) return { letters, stats };
    if (!best || rate(stats) > rate(best.stats)) best = { letters, stats };
  }
  return best!;
}
