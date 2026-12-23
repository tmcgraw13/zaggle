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
// The rules (scoring, dictionary, dealing) are in ../_shared/game.ts.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  COMBO_WINDOW_S, FREE_SHUFFLE_MAX_WORDS, GRACE_MS, RUN_SECONDS, SHUFFLE_PENALTY,
  canForm, comboMultiplier, countWords, difficultyBonus, inDictionary, json, corsHeaders,
  randomIndex, refill, removeLetters, wordPoints,
} from "../_shared/game.ts";

const TIMEZONE = Deno.env.get("CHALLENGE_TIMEZONE") ?? "America/New_York";
const DROP_HOUR = Number(Deno.env.get("CHALLENGE_DROP_HOUR") ?? 4);

function challengeDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(
    new Date(Date.now() - DROP_HOUR * 3_600_000),
  );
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
