// Daily challenge runs.
//
// Every player gets the same approved letter sequence for the challenge day
// and one 60-second run. The run lives in public.daily_runs and only this
// function (service role) writes it, so every word is checked and scored
// here, never trusted from the app:
//
//   start    create today's run (or resume one still on the clock)
//   play     { run_id, word }   validate, score, refill from the sequence
//   shuffle  { run_id }         swap 3 tiles for the next ones in the sequence
//
// Scoring mirrors the game server (backend/scoring.py, backend/main.py):
// letter values + length bonus, combo multiplier for words within 8s
// (x1 → x3), a difficulty bonus when the hand allows few words, and a
// 5-point shuffle cost unless the hand allows 15 words or fewer.
// The word list is the game's curated dictionary (backend/curated_dictionary.json).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import WORD_LIST from "./words.json" with { type: "json" };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ------------------------------------------------------------ rules
const RUN_SECONDS = 60;
const GRACE_MS = 2500; // network slack for a word sent in the last second
const HAND_SIZE = 7;
const COMBO_WINDOW_S = 8;
const SHUFFLE_PENALTY = 5;
const FREE_SHUFFLE_MAX_WORDS = 15;

const TIMEZONE = Deno.env.get("CHALLENGE_TIMEZONE") ?? "America/New_York";
const DROP_HOUR = Number(Deno.env.get("CHALLENGE_DROP_HOUR") ?? 4);

function challengeDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(
    new Date(Date.now() - DROP_HOUR * 3_600_000),
  );
}

const LETTER_VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10, _: 0,
};
const LENGTH_BONUS: Record<number, number> = { 3: 0, 4: 1, 5: 3, 6: 6, 7: 10 };

function wordPoints(word: string): number {
  return [...word].reduce((s, c) => s + (LETTER_VALUES[c] ?? 0), 0) + (LENGTH_BONUS[word.length] ?? 0);
}

function comboMultiplier(combo: number): number {
  return Math.min(1 + 0.5 * Math.max(combo - 1, 0), 3);
}

function difficultyBonus(count: number): number {
  if (count === 1) return 15;
  if (count <= 3) return 10;
  if (count <= 5) return 7;
  if (count <= 9) return 4;
  if (count <= 15) return 2;
  return 0;
}

// ------------------------------------------------------------ dictionary
const WORDS: string[] = (WORD_LIST as string[])
  .map((w) => w.toUpperCase())
  .filter((w) => w.length >= 3 && w.length <= 7);
const DICT = new Set(WORDS);
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function letterCounts(letters: Iterable<string>): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of letters) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
}

/** Can `word` (may contain "_") be built from `hand`, blanks covering missing letters? */
function canForm(hand: string[], word: string): boolean {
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

function inDictionary(word: string): boolean {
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
function countWords(hand: string[]): number {
  let n = 0;
  for (const w of WORDS) if (canForm(hand, w)) n++;
  return n;
}

/** Remove the letters of `word` from `hand`, using blanks for letters it lacks. */
function removeLetters(hand: string[], word: string): string[] {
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
const BAG_COUNTS: Record<string, number> = {
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2,
  N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, _: 2,
};
const BAG = Object.entries(BAG_COUNTS).flatMap(([l, n]) => Array(n).fill(l) as string[]);

function randomIndex(n: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % n;
}

/** Next letter of the day's sequence; past the end, draw from the bag. */
function draw(seq: string, index: number): string {
  return index < seq.length ? seq[index] : BAG[randomIndex(BAG.length)];
}

/** Fill to 7 from the sequence; if no word is possible, swap tiles (free) until one is. */
function refill(hand: string[], seq: string, index: number): { hand: string[]; index: number } {
  const h = [...hand];
  let i = index;
  while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  for (let attempt = 0; attempt < 6 && countWords(h) === 0; attempt++) {
    h.splice(0, 3);
    while (h.length < HAND_SIZE) h.push(draw(seq, i++));
  }
  return { hand: h, index: i };
}

// ------------------------------------------------------------ runs
interface Run {
  id: string;
  user_id: string;
  challenge_date: string;
  started_at: string;
  deadline: string;
  hand: string[];
  seq_index: number;
  score: number;
  combo: number;
  max_combo: number;
  last_play_at: string | null;
  words: { word: string; points: number }[];
  best_word: string | null;
  best_points: number;
  version: number;
}

function publicRun(run: Run, extra: Record<string, unknown> = {}) {
  return {
    run_id: run.id,
    challenge_date: run.challenge_date,
    started_at: run.started_at,
    deadline: run.deadline,
    run_seconds: RUN_SECONDS,
    server_now: new Date().toISOString(),
    finished: Date.now() > Date.parse(run.deadline),
    hand: run.hand,
    score: run.score,
    combo: run.combo,
    max_combo: run.max_combo,
    words: run.words,
    word_count: countWords(run.hand),
    combo_window: COMBO_WINDOW_S,
    ...extra,
  };
}

async function loadSequence(admin: SupabaseClient, day: string): Promise<string | null> {
  const { data } = await admin
    .from("daily_challenges")
    .select("letters, status")
    .eq("challenge_date", day)
    .maybeSingle();
  return data?.status === "approved" ? (data.letters as string) : null;
}

/** Write the new state only if nobody else updated the run meanwhile. */
async function save(admin: SupabaseClient, run: Run, patch: Partial<Run>): Promise<Run | null> {
  const { data, error } = await admin
    .from("daily_runs")
    .update({ ...patch, version: run.version + 1 })
    .eq("id", run.id)
    .eq("version", run.version)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as Run | null;
}

// ------------------------------------------------------------ handler
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Not signed in" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let body: { action?: string; run_id?: string; word?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  try {
    // ---------------------------------------------------- start / resume
    if (body.action === "start") {
      const day = challengeDay();
      const { data: existing } = await admin
        .from("daily_runs").select("*").eq("user_id", user.id).eq("challenge_date", day).maybeSingle();
      if (existing) return json(publicRun(existing as Run));

      const { data: banned } = await admin.rpc("is_banned", { p_user: user.id });
      if (banned) return json({ error: "This account can't play the daily challenge." }, 403);

      const { data: profile } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
      if (!profile) return json({ error: "Pick a name first" }, 400);

      const seq = await loadSequence(admin, day);
      if (!seq) return json({ error: "Today's challenge isn't ready yet" }, 404);

      const dealt = refill([], seq, 0);
      const now = Date.now();
      const { data: created, error } = await admin
        .from("daily_runs")
        .insert({
          user_id: user.id,
          challenge_date: day,
          started_at: new Date(now).toISOString(),
          deadline: new Date(now + RUN_SECONDS * 1000).toISOString(),
          hand: dealt.hand,
          seq_index: dealt.index,
        })
        .select("*")
        .single();
      if (error) {
        // Two starts at once: the unique (user, day) index lets one through.
        const { data: again } = await admin
          .from("daily_runs").select("*").eq("user_id", user.id).eq("challenge_date", day).maybeSingle();
        if (again) return json(publicRun(again as Run));
        throw error;
      }
      return json(publicRun(created as Run));
    }

    // ---------------------------------------------------- play / shuffle
    if (body.action !== "play" && body.action !== "shuffle") return json({ error: "Unknown action" }, 400);
    if (!body.run_id) return json({ error: "Missing run" }, 400);

    const { data: found } = await admin
      .from("daily_runs").select("*").eq("id", body.run_id).eq("user_id", user.id).maybeSingle();
    if (!found) return json({ error: "Run not found" }, 404);
    const run = found as Run;
    const now = Date.now();
    if (now > Date.parse(run.deadline) + GRACE_MS) {
      return json({ ...publicRun(run), message: "Time's up" }, 409);
    }
    const seq = (await loadSequence(admin, run.challenge_date)) ?? "";

    if (body.action === "shuffle") {
      const before = countWords(run.hand);
      const penalty = before > FREE_SHUFFLE_MAX_WORDS ? SHUFFLE_PENALTY : 0;
      const hand = [...run.hand];
      for (let k = 0; k < 3 && hand.length; k++) hand.splice(randomIndex(hand.length), 1);
      const dealt = refill(hand, seq, run.seq_index);
      const saved = await save(admin, run, {
        hand: dealt.hand,
        seq_index: dealt.index,
        score: Math.max(0, run.score - penalty),
      });
      if (!saved) return json({ error: "Busy, try again" }, 409);
      return json(publicRun(saved, {
        message: penalty ? `Hand shuffled (-${penalty} pts)` : "Hand shuffled",
        penalty_applied: penalty > 0,
        penalty_amount: penalty,
      }));
    }

    // play
    const word = String(body.word ?? "").toUpperCase();
    const breakCombo = async (message: string) => {
      const saved = run.combo ? await save(admin, run, { combo: 0, last_play_at: null }) : run;
      return json(publicRun(saved ?? run, { message, valid: false }));
    };
    if (!/^[A-Z_]{3,7}$/.test(word)) return breakCombo("Words are 3 to 7 letters");
    if (!canForm(run.hand, word)) return breakCombo("Letters used not in player hand");
    if (!inDictionary(word)) return breakCombo("Invalid word");

    const base = wordPoints(word);
    const withinWindow = run.last_play_at && now - Date.parse(run.last_play_at) <= COMBO_WINDOW_S * 1000;
    const combo = withinWindow ? run.combo + 1 : 1;
    const multiplier = comboMultiplier(combo);
    const comboBonus = Math.round(base * multiplier) - base;
    const toughBonus = difficultyBonus(countWords(run.hand));
    const points = base + comboBonus + toughBonus;

    const dealt = refill(removeLetters(run.hand, word), seq, run.seq_index);
    const best = points > run.best_points;
    const saved = await save(admin, run, {
      hand: dealt.hand,
      seq_index: dealt.index,
      score: run.score + points,
      combo,
      max_combo: Math.max(run.max_combo, combo),
      last_play_at: new Date(now).toISOString(),
      words: [...run.words, { word, points }],
      best_word: best ? word : run.best_word,
      best_points: best ? points : run.best_points,
    });
    if (!saved) return json({ error: "Busy, try again" }, 409);

    return json(publicRun(saved, {
      message: "Valid word",
      valid: true,
      base_points: base,
      combo_bonus: comboBonus,
      difficulty_bonus: toughBonus,
      points,
      multiplier,
    }));
  } catch (err) {
    console.error("daily-play failed:", err);
    return json({ error: "Something went wrong" }, 500);
  }
});
