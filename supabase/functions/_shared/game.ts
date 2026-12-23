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
export const GRACE_MS = 2500; // network slack for a word sent in the last second
export const HAND_SIZE = 7;
export const COMBO_WINDOW_S = 8;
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
  .filter((w) => w.length >= 3 && w.length <= 7);
export const DICT = new Set(WORDS);
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function letterCounts(letters: Iterable<string>): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of letters) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
}

/** Can `word` (may contain "_") be built from `hand`, blanks covering missing letters? */
export function canForm(hand: string[], word: string): boolean {
  const have = letterCounts(hand);
  let blanks = have.get("_") ?? 0;
  for (const [c, need] of letterCounts(word)) {
    if (c === "_") continue;
    const short = need - (have.get(c) ?? 0);
    if (short > 0) blanks -= short;
  }
  blanks -= letterCounts(word).get("_") ?? 0;
  return blanks >= 0;
}

export function inDictionary(word: string): boolean {
  if (!word.includes("_")) return DICT.has(word);
  const chars = [...word];
  const slots = chars.flatMap((c, i) => (c === "_" ? [i] : []));
  const tryAt = (k: number): boolean => {
    if (k === slots.length) return DICT.has(chars.join(""));
    for (const l of ALPHABET) {
      chars[slots[k]] = l;
      if (tryAt(k + 1)) return true;
    }
    chars[slots[k]] = "_";
    return false;
  };
  return tryAt(0);
}

/** Number of dictionary words the hand can make (same rule as the game's word count). */
export function countWords(hand: string[]): number {
  let n = 0;
  for (const w of WORDS) if (canForm(hand, w)) n++;
  return n;
}

/** Remove the letters of `word` from `hand`, using blanks for letters it lacks. */
export function removeLetters(hand: string[], word: string): string[] {
  const left = [...hand];
  for (const c of word) {
    let i = left.indexOf(c);
    if (i < 0) i = left.indexOf("_");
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

/** Fill to 7 from the sequence; if no word is possible, swap tiles (free) until one is. */
export function refill(hand: string[], seq: string, index: number): { hand: string[]; index: number } {
  const h = [...hand];
  let i = index;
  while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  for (let attempt = 0; attempt < 6 && countWords(h) === 0; attempt++) {
    h.splice(0, 3);
    while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  }
  return { hand: h, index: i };
}


/** A fresh random letter sequence from the bag (for live rooms). */
export function randomSequence(length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) s += BAG[randomIndex(BAG.length)];
  return s;
}
