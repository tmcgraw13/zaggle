/**
 * Local personal records + daily play streak, stored in localStorage.
 */
import { calculatePoints } from "./scoring";

const KEY = "zaggle:stats:v1";

export interface PersonalStats {
  gamesPlayed: number;
  bestScore: number;
  bestWord: string | null;
  bestWordScore: number;
  bestCombo: number;
  totalWords: number;
  streakDays: number;
  lastPlayedDay: string | null; // YYYY-MM-DD (local)
}

export interface GameRecordResult {
  stats: PersonalStats;
  previous: PersonalStats;
  newBestScore: boolean;
  newBestWord: boolean;
  newBestCombo: boolean;
  streakExtended: boolean;
}

const EMPTY: PersonalStats = {
  gamesPlayed: 0,
  bestScore: 0,
  bestWord: null,
  bestWordScore: 0,
  bestCombo: 0,
  totalWords: 0,
  streakDays: 0,
  lastPlayedDay: null,
};

function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function loadStats(): PersonalStats {
  if (typeof window === "undefined") return { ...EMPTY };
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function recordGame(game: {
  score: number;
  words: string[];
  maxCombo: number;
}): GameRecordResult {
  const previous = loadStats();
  const stats: PersonalStats = { ...previous };
  const isFirstGame = previous.gamesPlayed === 0;

  stats.gamesPlayed += 1;
  stats.totalWords += game.words.length;

  const newBestScore = game.score > previous.bestScore && !isFirstGame;
  stats.bestScore = Math.max(previous.bestScore, game.score);

  let newBestWord = false;
  for (const w of game.words) {
    const pts = calculatePoints(w);
    if (pts > stats.bestWordScore) {
      stats.bestWordScore = pts;
      stats.bestWord = w.toUpperCase();
      newBestWord = !isFirstGame;
    }
  }

  const newBestCombo = game.maxCombo > previous.bestCombo && !isFirstGame && game.maxCombo >= 2;
  stats.bestCombo = Math.max(previous.bestCombo, game.maxCombo);

  const today = new Date();
  const todayKey = dayKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  let streakExtended = false;
  if (previous.lastPlayedDay === todayKey) {
    // already counted today
  } else if (previous.lastPlayedDay === dayKey(yesterday)) {
    stats.streakDays = previous.streakDays + 1;
    streakExtended = true;
  } else {
    stats.streakDays = 1;
    streakExtended = true;
  }
  stats.lastPlayedDay = todayKey;

  try {
    window.localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    // storage full / disabled — ignore
  }

  return { stats, previous, newBestScore, newBestWord, newBestCombo, streakExtended };
}
