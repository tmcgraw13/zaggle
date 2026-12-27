/**
 * The game's rules, mirrored from supabase/functions/_shared/game.ts so a word
 * can be scored and new tiles dealt the moment it's played. The server still
 * decides: its answer replaces this one if they ever differ. Change both together.
 */
import { calculatePoints } from "@/utils/scoring";

export const HAND_SIZE = 7;
export const COMBO_WINDOW_MS = 8000;
export const SHUFFLE_PENALTY = 5;
export const FREE_SHUFFLE_MAX_WORDS = 15;
export const WILDCARD = "_";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export interface Dictionary {
  words: Set<string>;
  /** How many words a hand can make. */
  count(hand: string[]): number;
}

let loading: Promise<Dictionary | null> | null = null;

/** The word list, fetched once. Null if it can't be loaded; the server can still check words. */
export function loadDictionary(): Promise<Dictionary | null> {
  loading ??= fetch("/curated_dictionary.json")
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((list: string[]) => buildDictionary(list))
    .catch((err) => {
      console.error("Failed to load dictionary:", err);
      loading = null; // try again next time
      return null;
    });
  return loading;
}

export function buildDictionary(list: string[]): Dictionary {
  const words = list.map((w) => w.toUpperCase()).filter((w) => /^[A-Z]{3,7}$/.test(w));
  // Letter counts for every word, 26 bytes each, so a scan takes a couple of milliseconds.
  const counts = new Uint8Array(words.length * 26);
  words.forEach((w, i) => {
    for (let k = 0; k < w.length; k++) counts[i * 26 + w.charCodeAt(k) - 65]++;
  });
  return {
    words: new Set(words),
    count(hand) {
      const have = new Uint8Array(26);
      let blanks = 0;
      hand.forEach((c) => (c === WILDCARD ? blanks++ : have[c.charCodeAt(0) - 65]++));
      let n = 0;
      for (let i = 0; i < words.length; i++) {
        let left = blanks;
        for (let c = 0; c < 26 && left >= 0; c++) {
          const short = counts[i * 26 + c] - have[c];
          if (short > 0) left -= short;
        }
        if (left >= 0) n++;
      }
      return n;
    },
  };
}

/** The tiles that spell `word`, with "_" where a wildcard stands in. Null if the hand can't make it. */
export function tilesFor(hand: string[], word: string): string | null {
  const left = [...hand];
  let tiles = "";
  for (const c of word.split("")) {
    let i = left.indexOf(c);
    if (i < 0) i = left.indexOf(WILDCARD);
    if (i < 0) return null;
    tiles += left.splice(i, 1)[0];
  }
  return tiles;
}

/** The dictionary word `word` spells, with wildcards filled in. Null if there isn't one. */
export function resolveWord(words: Set<string>, word: string): string | null {
  const at = word.indexOf(WILDCARD);
  if (at < 0) return words.has(word) ? word : null;
  for (const l of ALPHABET.split("")) {
    const found = resolveWord(words, word.slice(0, at) + l + word.slice(at + 1));
    if (found) return found;
  }
  return null;
}

/** How a played word is stored: wildcard letters in lowercase ("CaT"). */
export function showWord(tiles: string, spelled: string): string {
  return spelled.split("").map((c, i) => (tiles[i] === WILDCARD ? c.toLowerCase() : c)).join("");
}

/** Bonus for a hand that allows few words. 15 or fewer also makes shuffling free. */
export function difficultyBonus(count: number): number {
  if (count === 1) return 15;
  if (count <= 3) return 10;
  if (count <= 5) return 7;
  if (count <= 9) return 4;
  if (count <= 15) return 2;
  return 0;
}

export interface Play {
  hand: string[];
  /** Letters still waiting after the new tiles were dealt. */
  next: string[];
  /** The new hand had no words, so tiles were swapped for free. */
  swapped: boolean;
  word: { word: string; points: number };
  base: number;
  bonus: number;
  combo: number;
  multiplier: number;
}

/**
 * What the server will answer for this word, or null if that can't be worked
 * out here (not a word, or too few upcoming letters known).
 */
export function predictPlay(dict: Dictionary, hand: string[], next: string[], word: string, comboBefore: number): Play | null {
  const tiles = tilesFor(hand, word);
  const spelled = resolveWord(dict.words, word);
  if (!tiles || !spelled || word.length < 3) return null;

  const base = calculatePoints(tiles);
  const bonus = difficultyBonus(dict.count(hand));
  const combo = comboBefore + 1;
  const multiplier = Math.min(1 + 0.5 * (combo - 1), 3);
  const points = Math.round(base * multiplier) + bonus;

  const h = [...hand];
  tiles.split("").forEach((c) => h.splice(h.indexOf(c), 1));
  let i = 0;
  let swapped = false;
  const fill = () => {
    while (h.length < HAND_SIZE) {
      if (i >= next.length) return false;
      h.push(next[i++]);
    }
    return true;
  };
  if (!fill()) return null;
  for (let attempt = 0; attempt < 6 && dict.count(h) === 0; attempt++) {
    swapped = true;
    h.splice(0, 3);
    if (!fill()) return null;
  }
  return { hand: h, next: next.slice(i), swapped, word: { word: showWord(tiles, spelled), points }, base, bonus, combo, multiplier };
}
